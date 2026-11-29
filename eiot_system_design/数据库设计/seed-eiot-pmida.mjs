#!/usr/bin/env node
/**
 * Idempotent PMIDA pilot seed script for the standalone `eiot` PostgreSQL database.
 * Reads live ThingsBoard UUIDs (tenant, users, Plant, ProductionLine, Processes, Equipment)
 * from `thingsboard` DB and populates `eiot.user_hosts`, `eiot.preset_versions`,
 * `eiot.agents`, `eiot.agent_targets`, and `eiot.agent_runs`.
 */
import net from 'node:net'
import crypto from 'node:crypto'

const PG_HOST = process.env.EIOT_PG_HOST || '10.88.0.2'
const PG_PORT = Number(process.env.EIOT_PG_PORT || '5432')
const PG_USER = process.env.EIOT_PG_USER || 'postgres'
const PG_PASSWORD = process.env.EIOT_PG_PASSWORD || 'chem_secret'

function hmac(k, d) { return crypto.createHmac('sha256', k).update(d).digest() }
function sha256(d) { return crypto.createHash('sha256').update(d).digest() }
function xorBuf(a, b) { const o = Buffer.alloc(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] ^ b[i]; return o }
function makeStartup(params) {
  const parts = []
  for (const [k, v] of Object.entries(params)) parts.push(Buffer.from(`${k}\0`), Buffer.from(`${v}\0`))
  parts.push(Buffer.from([0]))
  const body = Buffer.concat(parts)
  const buf = Buffer.alloc(8 + body.length)
  buf.writeInt32BE(8 + body.length, 0)
  buf.writeInt32BE(196608, 4)
  body.copy(buf, 8)
  return buf
}
function makeMessage(typeChar, payload) {
  const buf = Buffer.alloc(5 + payload.length)
  buf[0] = typeChar.charCodeAt(0)
  buf.writeInt32BE(4 + payload.length, 1)
  payload.copy(buf, 5)
  return buf
}
function pgExec(database, sql) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: PG_HOST, port: PG_PORT })
    let recv = Buffer.alloc(0), clientFirstBare = '', cols = [], rows = [], sent = false, errorMsg = null
    socket.on('connect', () => socket.write(makeStartup({ user: PG_USER, database })))
    socket.on('data', chunk => {
      recv = Buffer.concat([recv, chunk])
      while (recv.length >= 5) {
        const type = String.fromCharCode(recv[0]), len = recv.readInt32BE(1)
        if (recv.length < 1 + len) break
        const p = recv.subarray(5, 1 + len); recv = recv.subarray(1 + len)
        if (type === 'R') {
          const at = p.readInt32BE(0)
          if (at === 10) {
            const cn = crypto.randomBytes(18).toString('base64')
            clientFirstBare = `n=,r=${cn}`
            const mech = Buffer.from('SCRAM-SHA-256\0'), data = Buffer.from(`n,,${clientFirstBare}`)
            const out = Buffer.alloc(mech.length + 4 + data.length)
            mech.copy(out, 0); out.writeInt32BE(data.length, mech.length); data.copy(out, mech.length + 4)
            socket.write(makeMessage('p', out))
          } else if (at === 11) {
            const sf = p.subarray(4).toString('utf8')
            const m = Object.fromEntries(sf.split(',').map(x => [x[0], x.slice(2)]))
            const sp = crypto.pbkdf2Sync(PG_PASSWORD, Buffer.from(m.s, 'base64'), Number(m.i), 32, 'sha256')
            const ck = hmac(sp, 'Client Key'), sk = sha256(ck), cfw = `c=biws,r=${m.r}`
            const proof = xorBuf(ck, hmac(sk, `${clientFirstBare},${sf},${cfw}`)).toString('base64')
            socket.write(makeMessage('p', Buffer.from(`${cfw},p=${proof}`)))
          }
        } else if (type === 'T') {
          const c = p.readInt16BE(0); let off = 2; cols = []
          for (let i = 0; i < c; i++) { const e = p.indexOf(0, off); cols.push(p.subarray(off, e).toString('utf8')); off = e + 19 }
        } else if (type === 'D') {
          const c = p.readInt16BE(0); let off = 2; const r = {}
          for (let i = 0; i < c; i++) {
            const fl = p.readInt32BE(off); off += 4
            r[cols[i]] = fl === -1 ? null : p.subarray(off, off + fl).toString('utf8')
            if (fl > 0) off += fl
          }
          rows.push(r)
        } else if (type === 'E') errorMsg = p.toString('utf8').replace(/\0/g, ' ')
        else if (type === 'Z') {
          if (!sent) { sent = true; socket.write(makeMessage('Q', Buffer.from(sql + '\0'))) }
          else { socket.write(makeMessage('X', Buffer.alloc(0))); socket.end(); if (errorMsg) reject(new Error(errorMsg)); else resolve(rows) }
        }
      }
    })
    socket.on('error', reject)
  })
}

function deterministicUuid(tag) {
  const hex = crypto.createHash('sha256').update(`eiot-seed-v1:${tag}`).digest('hex').slice(0, 32)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
function sqlStr(v) { return `'${String(v).replaceAll("'", "''")}'` }

// 1. Read live ThingsBoard entities
const tbUsers = await pgExec('thingsboard', `
  SELECT id, tenant_id, email, authority
  FROM tb_user
  WHERE tenant_id <> '13814000-1dd2-11b2-8080-808080808080'
  ORDER BY created_time
`)
const primaryUser = tbUsers.find(u => u.email === 'tenant@thingsboard.org') || tbUsers[0]
if (!primaryUser) throw new Error('No tenant user found in ThingsBoard')
const TENANT_ID = primaryUser.tenant_id

const tbAssets = await pgExec('thingsboard', `
  SELECT a.id, a.name, a.type, a.label, r.from_id AS parent_id
  FROM asset a
  LEFT JOIN relation r ON r.to_id = a.id AND r.to_type = 'ASSET' AND r.from_type = 'ASSET' AND r.relation_type = 'Contains'
  WHERE a.tenant_id = ${sqlStr(TENANT_ID)} AND a.type IN ('工厂', '产线', '工序', '设备')
`)
const plant = tbAssets.find(a => a.type === '工厂')
const pmidaLine = tbAssets.find(a => a.type === '产线' && a.name === '双甘膦中试产线')
if (!plant || !pmidaLine) throw new Error('Missing Plant or 双甘膦中试产线 in ThingsBoard')

const byName = new Map(tbAssets.map(a => [a.name, a]))
const processChildren = tbAssets.filter(a => a.type === '工序' && a.parent_id === pmidaLine.id)
const equipByProcess = new Map()
for (const eq of tbAssets.filter(a => a.type === '设备')) {
  const list = equipByProcess.get(eq.parent_id) || []
  list.push(eq)
  equipByProcess.set(eq.parent_id, list)
}

// 2. Build SQL statements for eiot database
const stmts = ['BEGIN;']

// 2a. user_hosts for all tenant users
const hostByUserId = new Map()
for (const u of tbUsers) {
  if (u.tenant_id !== TENANT_ID) continue
  const hostId = deterministicUuid(`host:${u.id}`)
  hostByUserId.set(u.id, hostId)
  stmts.push(`
    INSERT INTO eiot.user_hosts (id, tenant_id, tb_user_id)
    VALUES (${sqlStr(hostId)}, ${sqlStr(TENANT_ID)}, ${sqlStr(u.id)})
    ON CONFLICT (tb_user_id) DO NOTHING;
  `)
}
const primaryHostId = hostByUserId.get(primaryUser.id)

// 2b. preset_versions (4 real industrial presets with rich definition JSONB)
const presets = [
  {
    key: 'hydration-distillation-preset',
    displayName: '水合精馏工艺诊断 Preset',
    versionLabel: 'v1.3.0',
    runtimePresetId: 'standard',
    definition: {
      model: 'Qwen3-8B (和邦知化 AI)',
      persona: '双甘膦水合与碱解精馏工艺分析专家',
      description: '面向双甘膦中试产线水合反应、碱解精馏与全线协同的运行配置模板，内置温度异常诊断与工艺偏差排查方法。',
      evalScore: '4.7/5',
      skills: ['反应温度异常诊断 v1.0.0', '时序趋势分析 v1.2.1', '工艺偏差分析 v1.2.0', '知识检索方法 v1.3.0'],
      tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
      knowledge: ['工艺操作规程', '设备维护手册', '历史故障案例'],
    },
  },
  {
    key: 'equipment-diagnosis-preset',
    displayName: '设备健康与异常诊断 Preset',
    versionLabel: 'v1.2.1',
    runtimePresetId: 'eiot-equipment',
    definition: {
      model: 'Qwen3-8B (和邦知化 AI)',
      persona: '化工动静设备健康诊断专家',
      description: '面向反应釜、脱色釜、换热器、结晶器、泵与过滤机的单设备巡检、换热效率评估与故障排查模板。',
      evalScore: '4.6/5',
      skills: ['设备健康评估 v1.1.0', '时序趋势分析 v1.2.1', '知识检索方法 v1.3.0'],
      tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
      knowledge: ['设备维护手册', '历史故障案例'],
    },
  },
  {
    key: 'charging-condensation',
    displayName: '配料缩合工艺监控 Preset',
    versionLabel: 'v1.2.0',
    runtimePresetId: 'standard',
    definition: {
      model: 'Qwen3-8B (和邦知化 AI)',
      persona: '配料缩合反应与传热控制专家',
      description: '覆盖配酸釜、缩合管式反应器与缩合换热器的温度、压力、配比联动监测与异常归因分析。',
      evalScore: '4.5/5',
      skills: ['反应温度异常诊断 v1.0.0', '工艺偏差分析 v1.2.0', '设备健康评估 v1.1.0'],
      tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search', 'Report Generator'],
      knowledge: ['工艺操作规程', '历史故障案例'],
    },
  },
  {
    key: 'process-optimization',
    displayName: '产线能效与收率优化 Preset',
    versionLabel: 'v1.1.0',
    runtimePresetId: 'standard',
    definition: {
      model: 'Qwen3-8B (和邦知化 AI)',
      persona: '双甘膦产线工艺优化与公用工程分析专家',
      description: '结合冷析结晶、除盐酸析、蒸发过滤与公用工程蒸汽/冷冻水管网数据，识别能耗与收率优化空间。',
      evalScore: '4.5/5',
      skills: ['时序趋势分析 v1.2.1', '工艺偏差分析 v1.2.0', '设备健康评估 v1.1.0'],
      tools: ['ThingsBoard Query', 'Python Analysis', 'Report Generator'],
      knowledge: ['工艺操作规程', '实验与分析报告'],
    },
  },
]

const presetIdByKey = new Map()
for (const p of presets) {
  const pid = deterministicUuid(`preset:${p.key}:${p.versionLabel}`)
  presetIdByKey.set(p.key, pid)
  const defJson = JSON.stringify(p.definition)
  const shaHex = crypto.createHash('sha256').update(defJson).digest('hex')
  stmts.push(`
    INSERT INTO eiot.preset_versions
      (id, tenant_id, preset_key, display_name, version_label, runtime_preset_id, definition, definition_sha256, published_by)
    VALUES
      (${sqlStr(pid)}, ${sqlStr(TENANT_ID)}, ${sqlStr(p.key)}, ${sqlStr(p.displayName)}, ${sqlStr(p.versionLabel)},
       ${sqlStr(p.runtimePresetId)}, ${sqlStr(defJson)}::jsonb, decode(${sqlStr(shaHex)}, 'hex'), ${sqlStr(primaryUser.id)})
    ON CONFLICT (tenant_id, preset_key, version_label) DO UPDATE
      SET display_name = EXCLUDED.display_name,
          runtime_preset_id = EXCLUDED.runtime_preset_id,
          definition = EXCLUDED.definition,
          definition_sha256 = EXCLUDED.definition_sha256;
  `)
}

// 2c. agents + agent_targets bound to REAL ThingsBoard UUIDs
const agentSpecs = [
  {
    slug: 'line-pmida',
    name: '双甘膦中试产线 Agent',
    scopeKind: 'line',
    responsibility: '覆盖水合精馏、脱色酸化、冷析过滤、除盐酸析、配料缩合与蒸发过滤全流程运行监控与异常协同诊断。',
    presetKey: 'hydration-distillation-preset',
    targetAssets: [pmidaLine.id],
    revision: 4,
  },
  ...processChildren.map((proc) => {
    const presetMap = {
      水合精馏: 'hydration-distillation-preset',
      脱色酸化: 'equipment-diagnosis-preset',
      冷析过滤: 'process-optimization',
      除盐酸析: 'process-optimization',
      除盐淘洗: 'process-optimization',
      二乙酸输送: 'equipment-diagnosis-preset',
      配料缩合: 'charging-condensation',
      蒸发过滤: 'process-optimization',
      尾气处理: 'equipment-diagnosis-preset',
      公用工程总管: 'process-optimization',
    }
    const respMap = {
      水合精馏: '监控 0701 水合釜、外冷器与碱解精馏塔的碱腈比、温度及塔压稳定。',
      脱色酸化: '跟踪脱色釜温控、pH 调节与液位稳定，保障一钠盐色度达标。',
      冷析过滤: '监控 IDA 冷析结晶温度曲线、冷冻水回水温差与带滤机负荷。',
      除盐酸析: '监测除盐釜温压与真空带滤机分离效率，识别堵滤风险。',
      除盐淘洗: '监测盐洗与打浆工序液位、泵频与含盐指标稳定性。',
      二乙酸输送: '监测缓冲储罐液位与输送泵变频负载，保障下游配料稳定供料。',
      配料缩合: '协同分析缩合管式反应器温压与缩合换热器传热效率。',
      蒸发过滤: '跟踪蒸发结晶真空度、蒸汽耗量与双甘膦成品干燥过滤工况。',
      尾气处理: '监控氨水/碱液吸收塔压差、循环泵状态与环保排放达标情况。',
      公用工程总管: '巡检冷冻水总管温度与中低压蒸汽总管压力波动，联动上下游能耗分析。',
    }
    const eqIds = (equipByProcess.get(proc.id) || []).map(e => e.id)
    return {
      slug: `proc-${proc.name}`,
      name: `${proc.name}工序 Agent`,
      scopeKind: 'process',
      responsibility: respMap[proc.name] || `负责${proc.name}工序运行监控与异常诊断。`,
      presetKey: presetMap[proc.name] || 'equipment-diagnosis-preset',
      targetAssets: [proc.id, ...eqIds],
      revision: proc.name === '水合精馏' ? 3 : 2,
    }
  }),
  ...[
    { code: '0701-R-01', title: '0701-R-01 水合反应釜', presetKey: 'hydration-distillation-preset', resp: '实时监控水合釜温度 07TIC-01101、压力 07PI-01106、液位与碱腈比，及时定位温升根因。', revision: 5 },
    { code: '0701-R-03', title: '0701-R-03 碱解反应精馏塔', presetKey: 'hydration-distillation-preset', resp: '跟踪精馏塔顶压 07PIC-01105、塔釜温度与二钠盐 IDA 在线分析数据。', revision: 2 },
    { code: '0702-R-02', title: '0702-R-02 一钠盐脱色釜', presetKey: 'equipment-diagnosis-preset', resp: '监测脱色釜温度、液位与 pH 控制稳定性，识别搅拌与泵送异常。', revision: 2 },
    { code: '0703-CR-01', title: '0703-CR-01 IDA冷析结晶器', presetKey: 'process-optimization', resp: '监控冷析结晶温度与冷冻水循环温差，保障晶体粒度与过滤效率。', revision: 2 },
    { code: '0708-R-01', title: '0708-R-01 缩合管式反应器', presetKey: 'charging-condensation', resp: '监测缩合反应温度 07TIC-08205、压力 07PI-08202 及配酸/甲醛进料流量。', revision: 3 },
    { code: '0708-E-01', title: '0708-E-01 缩合换热器', presetKey: 'equipment-diagnosis-preset', resp: '评估缩合换热器进出口温差、蒸汽流量与传热结垢趋势。', revision: 3 },
    { code: '0709-CR-02', title: '0709-CR-02 双甘膦蒸发结晶器', presetKey: 'process-optimization', resp: '监测蒸发结晶温度、真空压力与二次蒸汽冷凝负荷。', revision: 2 },
  ].filter(item => byName.has(item.code)).map(item => ({
    slug: `eq-${item.code}`,
    name: `${item.title} Agent`,
    scopeKind: 'equipment',
    responsibility: item.resp,
    presetKey: item.presetKey,
    targetAssets: [byName.get(item.code).id],
    revision: item.revision,
  })),
]

const agentIdBySlug = new Map()
for (const a of agentSpecs) {
  const aid = deterministicUuid(`agent:${a.slug}`)
  agentIdBySlug.set(a.slug, { id: aid, presetId: presetIdByKey.get(a.presetKey), targetId: a.targetAssets[0] })
  stmts.push(`
    INSERT INTO eiot.agents
      (id, tenant_id, plant_asset_id, name, scope_kind, responsibility, preset_version_id, enabled, revision, created_by, updated_by)
    VALUES
      (${sqlStr(aid)}, ${sqlStr(TENANT_ID)}, ${sqlStr(plant.id)}, ${sqlStr(a.name)}, ${sqlStr(a.scopeKind)},
       ${sqlStr(a.responsibility)}, ${sqlStr(presetIdByKey.get(a.presetKey))}, true, ${a.revision},
       ${sqlStr(primaryUser.id)}, ${sqlStr(primaryUser.id)})
    ON CONFLICT (tenant_id, plant_asset_id, name) DO NOTHING;
  `)
  for (const tid of a.targetAssets) {
    stmts.push(`
      INSERT INTO eiot.agent_targets (tenant_id, agent_id, tb_entity_type, tb_entity_id)
      VALUES (${sqlStr(TENANT_ID)}, ${sqlStr(aid)}, 'ASSET', ${sqlStr(tid)})
      ON CONFLICT DO NOTHING;
    `)
  }
}

// 2d. Initial realistic runs in eiot.agent_runs
const now = Date.now()
const runSpecs = [
  {
    slug: 'run-r01-latest',
    agentSlug: 'eq-0701-R-01',
    trigger: 'manual',
    status: 'succeeded',
    offsetMin: 25,
    durationSec: 28,
    summary: '0701-R-01 水合反应釜实时温度 39.94 °C、压力 -0.30 kPa、液位 42.95%，碱液流量 69.48 kg/h，整体运行平稳，无超温告警。',
  },
  {
    slug: 'run-pmida-patrol',
    agentSlug: 'line-pmida',
    trigger: 'scheduled',
    status: 'succeeded',
    offsetMin: 55,
    durationSec: 46,
    summary: '双甘膦中试产线 10 个工序定时巡检完成：水合精馏与脱色酸化运行正常，建议持续关注 0708-E-01 缩合换热器温差变化。',
  },
  {
    slug: 'run-e01-heat',
    agentSlug: 'eq-0708-E-01',
    trigger: 'alarm',
    status: 'succeeded',
    offsetMin: 110,
    durationSec: 41,
    summary: '0708-E-01 缩合换热器传热温差较基准略有下降，建议人工复核冷凝液罐 0708-T-01 排放与管程结垢情况。',
  },
  {
    slug: 'run-r03-distill',
    agentSlug: 'eq-0701-R-03',
    trigger: 'scheduled',
    status: 'succeeded',
    offsetMin: 170,
    durationSec: 24,
    summary: '0701-R-03 碱解反应精馏塔塔顶压力与塔釜温度稳定在目标区间，二钠盐 IDA 在线组分达标。',
  },
  {
    slug: 'run-cond-r01',
    agentSlug: 'eq-0708-R-01',
    trigger: 'scheduled',
    status: 'succeeded',
    offsetMin: 230,
    durationSec: 31,
    summary: '0708-R-01 缩合管式反应器实测温度 119.98 °C，进料流量与反应压力均处于工艺窗口内。',
  },
]

for (const r of runSpecs) {
  const ref = agentIdBySlug.get(r.agentSlug)
  if (!ref) continue
  const runId = deterministicUuid(`run:${r.slug}`)
  const reqKey = deterministicUuid(`req:${r.slug}`)
  const createdAt = new Date(now - r.offsetMin * 60_000).toISOString()
  const startedAt = new Date(now - r.offsetMin * 60_000 + 2000).toISOString()
  const finishedAt = new Date(now - r.offsetMin * 60_000 + (2 + r.durationSec) * 1000).toISOString()
  stmts.push(`
    INSERT INTO eiot.agent_runs
      (id, tenant_id, host_id, agent_id, preset_version_id, target_type, target_id, trigger_kind, request_key,
       status, summary, summary_published_at, created_at, started_at, finished_at)
    VALUES
      (${sqlStr(runId)}, ${sqlStr(TENANT_ID)}, ${sqlStr(primaryHostId)}, ${sqlStr(ref.id)}, ${sqlStr(ref.presetId)},
       'ASSET', ${sqlStr(ref.targetId)}, ${sqlStr(r.trigger)}, ${sqlStr(reqKey)},
       ${sqlStr(r.status)}, ${sqlStr(r.summary)}, ${sqlStr(finishedAt)}, ${sqlStr(createdAt)}, ${sqlStr(startedAt)}, ${sqlStr(finishedAt)})
    ON CONFLICT (tenant_id, host_id, request_key) DO NOTHING;
  `)
}

stmts.push('COMMIT;')
await pgExec('eiot', stmts.join('\n'))

const counts = await pgExec('eiot', `
  SELECT 'user_hosts' AS table_name, count(*) AS rows FROM eiot.user_hosts
  UNION ALL SELECT 'preset_versions', count(*) FROM eiot.preset_versions
  UNION ALL SELECT 'agents', count(*) FROM eiot.agents
  UNION ALL SELECT 'agent_targets', count(*) FROM eiot.agent_targets
  UNION ALL SELECT 'agent_runs', count(*) FROM eiot.agent_runs
  ORDER BY table_name
`)
console.log('Seeded eiot database cleanly:')
console.log(JSON.stringify({ tenantId: TENANT_ID, plantId: plant.id, pmidaLineId: pmidaLine.id, counts }, null, 2))
