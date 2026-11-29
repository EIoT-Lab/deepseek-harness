/**
 * Session-level EIoT target binding: persists which ThingsBoard entity one
 * Session is scoped to (`eiot/target-bound`) and projects it for runtime tools
 * and prompt assembly.
 *
 * @module @deepseek-ai/dsh-thingsboard/eiot-target
 */
import { Context, Service } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type {} from '@deepseek-ai/dsh-client-connection'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition, ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { z as wire } from 'zod'
import type {} from './eiot-api.ts'

/** Immutable ThingsBoard target identity persisted on one Session. */
export interface EiotTargetBinding {
  readonly scopeKind: 'line' | 'process' | 'equipment'
  readonly tbEntityType: 'ASSET' | 'DEVICE'
  readonly tbEntityId: string
  readonly code: string
  readonly label: string
  readonly processName?: string | undefined
  readonly agentId?: string | undefined
  readonly presetVersionId?: string | undefined
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * Binds this Session to one ThingsBoard industrial asset before its first turn.
     * Replayed on resume so equipment-scoped tools and prompt context recover the same target.
     */
    'eiot/target-bound': EiotTargetBinding
  }
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Bound ThingsBoard asset for this Session, or null for unbound conversations. */
    eiotTarget: EiotTargetBinding | null
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    eiotTarget: EiotTargetService
  }
}

const eiotTargetSchema = wire.object({
  scopeKind: wire.enum(['line', 'process', 'equipment']),
  tbEntityType: wire.enum(['ASSET', 'DEVICE']),
  tbEntityId: wire.uuid(),
  code: wire.string().min(1).max(160),
  label: wire.string().min(1).max(200),
  processName: wire.string().min(1).max(160).optional(),
  agentId: wire.uuid().optional(),
  presetVersionId: wire.uuid().optional(),
}).strict()

const bindSessionRequestSchema = eiotTargetSchema.extend({
  sessionId: wire.string().min(1).max(128),
  createRun: wire.boolean().optional(),
  triggerKind: wire.enum(['manual', 'alarm', 'scheduled', 'continue_chat']).optional(),
  summary: wire.string().max(2000).optional(),
}).strict()

const eiotTargetProjectionDefinition = {
  key: 'eiotTarget',
  stateSchema: wire.union([eiotTargetSchema, wire.null()]),
  init: () => null,
  apply: (state, event) => (event.type === 'eiot/target-bound' ? event.data : state),
  wire: {
    viewSchema: wire.union([eiotTargetSchema, wire.null()]),
    view: state => state,
  },
  stateVersion: 1,
} satisfies ProjectionDefinition<'eiotTarget', EiotTargetBinding | null>

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

/** Host service owning Session target bindings and their HTTP bind endpoint. */
export class EiotTargetService extends Service {
  static inject = ['sessionProjections', 'agents', 'connection', 'thingsboard']

  private targetHandle!: ProjectionHandle<EiotTargetBinding | null>
  private readonly owner: Context

  /**
   * @param ctx - Host context with Session projections, Agent registry, and HTTP routes.
   */
  constructor(ctx: Context) {
    super(ctx, 'eiotTarget')
    this.owner = ctx
  }

  protected async [Service.init](): Promise<void> {
    this.targetHandle = await this.owner.sessionProjections.register(eiotTargetProjectionDefinition)
    this.owner.effect(() => this.owner.connection.fetch.register({
      path: '/api/thingsboard/eiot/sessions/bind',
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const text = await request.text()
        if (Buffer.byteLength(text, 'utf8') > 16 * 1024) return json({ code: 'payload-too-large' }, 413)
        let raw: unknown
        try {
          raw = JSON.parse(text)
        } catch {
          return json({ code: 'invalid-json' }, 400)
        }
        const parsed = bindSessionRequestSchema.safeParse(raw)
        if (!parsed.success) return json({ code: 'invalid-target-binding' }, 400)
        const { sessionId, createRun, triggerKind, summary, ...targetFields } = parsed.data
        const agent = this.owner.agents.get(brandString<SessionId>(sessionId))
        if (agent === undefined) return json({ code: 'session-not-active' }, 404)
        const binding: EiotTargetBinding = {
          scopeKind: targetFields.scopeKind,
          tbEntityType: targetFields.tbEntityType,
          tbEntityId: targetFields.tbEntityId,
          code: targetFields.code,
          label: targetFields.label,
          ...(targetFields.processName === undefined ? {} : { processName: targetFields.processName }),
          ...(targetFields.agentId === undefined ? {} : { agentId: targetFields.agentId }),
          ...(targetFields.presetVersionId === undefined ? {} : { presetVersionId: targetFields.presetVersionId }),
        }
        try {
          this.bindTarget(agent.session, binding)
        } catch (error) {
          if (error instanceof HarnessError && error.code === 'EIOT_TARGET_LOCKED') {
            return json({ code: 'target-locked', message: error.message }, 409)
          }
          throw error
        }
        if (createRun === true && binding.agentId !== undefined) {
          await this.owner.thingsboard.recordRunForSession({
            agentId: binding.agentId,
            targetId: binding.tbEntityId,
            sessionId,
            triggerKind: triggerKind ?? 'manual',
            ...(summary === undefined ? {} : { summary }),
          })
        }
        return json({ bound: binding })
      },
    }), 'thingsboard: eiot session target bind endpoint')
  }

  /**
   * Read the ThingsBoard target bound to one Session, or null when unbound.
   * @param session - Session whose target binding is queried.
   * @returns Current target binding, or null.
   */
  targetForSession(session: Session): EiotTargetBinding | null {
    return this.targetHandle.stateOf(session)
  }

  /**
   * Persist a ThingsBoard target binding onto a blank Session before its first turn.
   * @param session - Blank Session to bind.
   * @param target - Validated ThingsBoard asset binding.
   * @returns The committed binding.
   * @throws HarnessError `EIOT_TARGET_LOCKED` when the Session has already started a turn.
   */
  bindTarget(session: Session, target: EiotTargetBinding): EiotTargetBinding {
    const validated = eiotTargetSchema.parse(target)
    const boundary = this.owner.agents.turnBoundaryOf(session)
    if (boundary.openTurnStartSeq !== null || boundary.lastTurn > 0) {
      throw new HarnessError('Cannot change the bound industrial target after a session has started.', 'EIOT_TARGET_LOCKED')
    }
    const binding: EiotTargetBinding = {
      scopeKind: validated.scopeKind,
      tbEntityType: validated.tbEntityType,
      tbEntityId: validated.tbEntityId,
      code: validated.code,
      label: validated.label,
      ...(validated.processName === undefined ? {} : { processName: validated.processName }),
      ...(validated.agentId === undefined ? {} : { agentId: validated.agentId }),
      ...(validated.presetVersionId === undefined ? {} : { presetVersionId: validated.presetVersionId }),
    }
    session.append('eiot/target-bound', binding)
    return binding
  }
}

export default EiotTargetService
