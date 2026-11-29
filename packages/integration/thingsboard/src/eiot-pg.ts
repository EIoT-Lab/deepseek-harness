/** Minimal PostgreSQL wire-protocol v3 client with SCRAM-SHA-256 and parameterized queries. */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'
import { connect } from 'node:net'

/** Supported scalar parameter values for extended-protocol text bindings. */
export type PgParam = string | number | boolean | null

/** One result row returned as column-name-to-text-or-null pairs. */
export type PgRow = Readonly<Record<string, string | null>>

interface PgConnectionConfig {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
  readonly database: string
}

function hmacSha256(key: Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

function sha256(data: Buffer | string): Buffer {
  return createHash('sha256').update(data).digest()
}

function xorBuffers(a: Buffer, b: Buffer): Buffer {
  const out = Buffer.alloc(a.length)
  for (let i = 0; i < a.length; i++) out[i] = (a[i] ?? 0) ^ (b[i] ?? 0)
  return out
}

function makeStartupPacket(params: Readonly<Record<string, string>>): Buffer {
  const chunks: Buffer[] = []
  for (const [key, value] of Object.entries(params)) {
    chunks.push(Buffer.from(`${key}\0`, 'utf8'), Buffer.from(`${value}\0`, 'utf8'))
  }
  chunks.push(Buffer.from([0]))
  const body = Buffer.concat(chunks)
  const buf = Buffer.alloc(8 + body.length)
  buf.writeInt32BE(8 + body.length, 0)
  buf.writeInt32BE(196608, 4)
  body.copy(buf, 8)
  return buf
}

function makeMessage(typeChar: string, payload: Buffer): Buffer {
  const buf = Buffer.alloc(5 + payload.length)
  buf[0] = typeChar.charCodeAt(0)
  buf.writeInt32BE(4 + payload.length, 1)
  payload.copy(buf, 5)
  return buf
}

function encodeParam(value: PgParam): Buffer {
  if (value === null) {
    const out = Buffer.alloc(4)
    out.writeInt32BE(-1, 0)
    return out
  }
  const text = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value)
  const bytes = Buffer.from(text, 'utf8')
  const out = Buffer.alloc(4 + bytes.length)
  out.writeInt32BE(bytes.length, 0)
  bytes.copy(out, 4)
  return out
}

function buildExtendedQueryBatch(sql: string, params: readonly PgParam[]): Buffer {
  const sqlBytes = Buffer.from(`${sql}\0`, 'utf8')
  // Parse: unnamed statement ('\0') + query + 0 parameter OIDs (let PG infer)
  const parsePayload = Buffer.alloc(1 + sqlBytes.length + 2)
  parsePayload[0] = 0
  sqlBytes.copy(parsePayload, 1)
  parsePayload.writeInt16BE(0, 1 + sqlBytes.length)

  // Bind: unnamed portal ('\0') + unnamed statement ('\0') + 0 format codes + N params + 0 result format codes
  const encodedParams = params.map(encodeParam)
  const paramCount = Buffer.alloc(2)
  paramCount.writeInt16BE(params.length, 0)
  const bindPayload = Buffer.concat([
    Buffer.from([0, 0, 0, 0]),
    paramCount,
    ...encodedParams,
    Buffer.from([0, 0]),
  ])

  // Describe unnamed portal ('P' + '\0')
  const describePayload = Buffer.from('P\0', 'utf8')
  // Execute unnamed portal ('\0' + maxRows 0 = unlimited)
  const executePayload = Buffer.from([0, 0, 0, 0, 0])

  return Buffer.concat([
    makeMessage('P', parsePayload),
    makeMessage('B', bindPayload),
    makeMessage('D', describePayload),
    makeMessage('E', executePayload),
    makeMessage('S', Buffer.alloc(0)),
  ])
}

/**
 * Parse a PostgreSQL connection URL into validated connection parameters.
 * @param urlString - `postgres://` or `postgresql://` connection URL.
 * @returns Parsed host, port, user, password, and database.
 */
export function parsePgUrl(urlString: string): PgConnectionConfig {
  const parsed = new URL(urlString)
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(`Unsupported PostgreSQL protocol: ${parsed.protocol}`)
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//u, ''))
  if (database === '') throw new Error('PostgreSQL connection URL must specify a database name')
  return {
    host: parsed.hostname || '127.0.0.1',
    port: parsed.port === '' ? 5432 : Number(parsed.port),
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || ''),
    database,
  }
}

/** Lightweight parameterized query runner against one PostgreSQL database. */
export class EiotPgClient {
  private readonly config: PgConnectionConfig

  /**
   * Construct a PostgreSQL client from a connection URL and timeout.
   * @param url - Connection URL (`postgres://user:pass@host:port/db`).
   * @param timeoutMs - Per-query TCP & execution timeout in milliseconds.
   */
  constructor(url: string, private readonly timeoutMs = 5000) {
    this.config = parsePgUrl(url)
  }

  /**
   * Execute one parameterized SQL statement using the extended query protocol.
   * @param sql - SQL text using `$1`, `$2`, ... placeholders.
   * @param params - Positional scalar parameters bound safely outside SQL parsing.
   * @returns Result rows as string-or-null column maps.
   */
  query(sql: string, params: readonly PgParam[] = []): Promise<readonly PgRow[]> {
    const { host, port, user, password, database } = this.config
    return new Promise((resolve, reject) => {
      const socket = connect({ host, port })
      let settled = false
      let recv: Buffer = Buffer.alloc(0)
      let clientFirstBare = ''
      let columns: string[] = []
      const rows: Record<string, string | null>[] = []
      let querySent = false
      let pgError: string | undefined

      const finish = (err: Error | undefined): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        socket.destroy()
        if (err !== undefined) reject(err)
        else resolve(rows)
      }

      const timer = setTimeout(() => {
        finish(new Error(`PostgreSQL query timed out after ${String(this.timeoutMs)}ms`))
      }, this.timeoutMs)
      timer.unref()

      socket.on('connect', () => {
        socket.write(makeStartupPacket({ user, database, client_encoding: 'UTF8' }))
      })

      socket.on('data', (chunk: Buffer) => {
        recv = Buffer.concat([recv, chunk])
        while (recv.length >= 5) {
          const type = String.fromCharCode(recv[0] ?? 0)
          const length = recv.readInt32BE(1)
          if (recv.length < 1 + length) break
          const payload = recv.subarray(5, 1 + length)
          recv = recv.subarray(1 + length)

          if (type === 'R') {
            const authType = payload.readInt32BE(0)
            if (authType === 3) {
              socket.write(makeMessage('p', Buffer.from(`${password}\0`, 'utf8')))
            } else if (authType === 5) {
              const salt = payload.subarray(4, 8)
              const inner = createHash('md5').update(`${password}${user}`).digest('hex')
              const outer = createHash('md5').update(Buffer.concat([Buffer.from(inner), salt])).digest('hex')
              socket.write(makeMessage('p', Buffer.from(`md5${outer}\0`, 'utf8')))
            } else if (authType === 10) {
              const nonce = randomBytes(18).toString('base64')
              clientFirstBare = `n=,r=${nonce}`
              const mech = Buffer.from('SCRAM-SHA-256\0', 'utf8')
              const data = Buffer.from(`n,,${clientFirstBare}`, 'utf8')
              const out = Buffer.alloc(mech.length + 4 + data.length)
              mech.copy(out, 0)
              out.writeInt32BE(data.length, mech.length)
              data.copy(out, mech.length + 4)
              socket.write(makeMessage('p', out))
            } else if (authType === 11) {
              const serverFirst = payload.subarray(4).toString('utf8')
              const fields = Object.fromEntries(serverFirst.split(',').map(part => [part.slice(0, 1), part.slice(2)]))
              const salt = Buffer.from(fields.s ?? '', 'base64')
              const iterations = Number(fields.i ?? '4096')
              const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
              const clientKey = hmacSha256(salted, 'Client Key')
              const storedKey = sha256(clientKey)
              const withoutProof = `c=biws,r=${fields.r ?? ''}`
              const authMessage = `${clientFirstBare},${serverFirst},${withoutProof}`
              const signature = hmacSha256(storedKey, authMessage)
              const proof = xorBuffers(clientKey, signature).toString('base64')
              socket.write(makeMessage('p', Buffer.from(`${withoutProof},p=${proof}`, 'utf8')))
            }
          } else if (type === 'T') {
            const count = payload.readInt16BE(0)
            let offset = 2
            columns = []
            for (let i = 0; i < count; i++) {
              const nul = payload.indexOf(0, offset)
              columns.push(payload.subarray(offset, nul).toString('utf8'))
              offset = nul + 19
            }
          } else if (type === 'D') {
            const count = payload.readInt16BE(0)
            let offset = 2
            const row: Record<string, string | null> = {}
            for (let i = 0; i < count; i++) {
              const colName = columns[i]
              const fieldLen = payload.readInt32BE(offset)
              offset += 4
              const value = fieldLen === -1 ? null : payload.subarray(offset, offset + fieldLen).toString('utf8')
              if (fieldLen > 0) offset += fieldLen
              if (colName !== undefined) row[colName] = value
            }
            rows.push(row)
          } else if (type === 'E') {
            pgError = payload.toString('utf8').replaceAll('\0', ' ').trim()
          } else if (type === 'Z') {
            if (!querySent) {
              querySent = true
              socket.write(buildExtendedQueryBatch(sql, params))
            } else {
              socket.write(makeMessage('X', Buffer.alloc(0)))
              finish(pgError === undefined ? undefined : new Error(pgError))
              return
            }
          }
        }
      })

      socket.on('error', (error: Error) => {
        finish(error)
      })
    })
  }
}
