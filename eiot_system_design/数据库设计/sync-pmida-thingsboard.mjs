/**
 * ThingsBoard 双甘膦中试产线五层资产与测点建树及清理脚本（幂等，默认 --dry-run）。
 *
 * 用法：
 *   TB_USERNAME=tenant@thingsboard.org TB_PASSWORD=你的密码 \
 *     node eiot_system_design/数据库设计/sync-pmida-thingsboard.mjs --dry-run
 *
 *   TB_USERNAME=tenant@thingsboard.org TB_PASSWORD=你的密码 \
 *     node eiot_system_design/数据库设计/sync-pmida-thingsboard.mjs --apply
 *
 * 可选环境变量：
 *   THINGSBOARD_URL  ThingsBoard 地址，默认 http://10.88.0.2:18080
 *   TB_USERNAME      租户管理员邮箱，默认 tenant@thingsboard.org
 *   TB_PASSWORD      租户管理员密码（必填）
 *
 * 可选参数：
 *   --dry-run        仅读取现场状态并打印计划变更（默认）
 *   --apply          通过 ThingsBoard REST API 实际执行变更
 *   --skip-delete    执行建树与修复，但跳过删除 80 个 0 遥测占位 Device
 */

const TB_URL = (process.env.THINGSBOARD_URL || 'http://10.88.0.2:18080').replace(/\/$/, '')
const TB_USERNAME = process.env.TB_USERNAME || 'tenant@thingsboard.org'
const TB_PASSWORD = process.env.TB_PASSWORD || ''

const args = new Set(process.argv.slice(2))
const APPLY = args.has('--apply')
const SKIP_DELETE = args.has('--skip-delete')

const PLANT_NAME = '和邦化工'
const LINE_NAMES = ['双甘膦中试产线', '二乙腈产线', '草甘膦中试产线']
const PMIDA_LINE_NAME = '双甘膦中试产线'
const PROCESS_PROFILE_NAME = '工序'
const EQUIPMENT_PROFILE_NAME = '设备'

/**
 * 10 个工序 -> 66 台设备 Asset -> 520 个真实 Device（375 实时 + 145 手填录入）
 * 已对照 10.88.0.2:5432 thingsboard 库 100% 校验：0 漏点、0 重复、0 虚构位号。
 */
const HIERARCHY = {
  '公用工程总管': {
    '07-UTIL-HDR': {
      label: '公用工程总管网',
      devices: ['07TI-05002', '07PI-05014', '07PI-05019', '07PI-05025', '07PI-05032', '07PI-05033', '07PI-05034'],
    },
    '07-UTIL-SEAL': {
      label: '机封水系统',
      devices: ['07LI-06101', '07AI-02301A', '07AI-02302', '07P0307'],
    },
  },
  '水合精馏': {
    '0701-R-01': {
      label: '水合反应釜',
      devices: [
        '07TIC-01101', '07PI-01106', '07LIC-01101', '07TI-0101', '07TI-01102', '07DI-01101',
        '07FI-01101', '07FI-0111', '07FIC-01102', '07FIC-01106', '07WI-01102A',
        '07AI-40120', '07AI-40122', 'JQB_SHEDINGZHI', 'TX-JQB',
        '07AG0101', '07SI-01AG01', '07P0101A', '07P0101B', '07SI-01P01A', '07SI-01P01B',
        '07SIC-01P01A', '07SIC-01P01B', '07PI-0101', '07PI-0102',
        '07XV-01101', '07XV-01102', '07XV-01103', '07XV-01104', '07XV-01104B',
        '07XV-01105', '07XV-01105B', '07XV-01106', '07XV-01106B', '07XV-01107', '07XV-01107B',
        '07XV-01108', '07XV-01108B', '07XV-01109', '07XV-01109B', '07XV-01110', '07XV-01110B',
        '0701ac-001', '0701ac-003', '0701ac-004', '0701fq-001', '0701fq-003',
        '0701wt-001', '0701wt-002', '0701wt-003',
      ],
    },
    '0701-E-02A': {
      label: '水合冷却器A',
      devices: ['07TI-0102', '07TI-0103', '07TI-0104', '07TI-0105', '07FI-012'],
    },
    '0701-E-02B': { label: '水合冷却器B', devices: [] },
    '0701-V-01': {
      label: '清洗液罐',
      devices: ['07LI-01107', '07TIC-01112', '07PI-0103', '07P0104', '07P0106', '07XV-01111', '07XV-01112', '07XV-01113'],
    },
    '0701-R-03': {
      label: '碱解反应精馏塔',
      devices: [
        '07TI-01103', '07TI-01104', '07TI-01105', '07TI-01106', '07TI-01107', '07TI-01108', '07TI-01111', '07TIC-01104',
        '07PI-01101', '07PI-01102', '07PI-01103', '07PI-01104', '07PIC-01105', '07PI-0104',
        '07LIC-01102', '07FI-01104', '07FI-01108', '07FI-02101',
        '07AI-40025', '07AI-40029',
        '07P0103', '07SI-01P03', '07XV-01114', '07XV-01115', '07XV-01116', '07XV-01118', '07XV-01120',
        '0701ac-005', '0701ac-006', '0701ac-007', '0701ac-008', '0701ac-009',
        '0701ac-0010', '0701ac-010', '0701ac-011', '0701ac-012', '0701pH-001', '0701ran-001',
      ],
    },
    '0701-E-03': { label: '碱解再沸器', devices: ['07FI-01105'] },
    '0701-E-05': { label: '氨精馏冷却器1', devices: ['07TI-01109', '07TIC-01110', '07XV-01121'] },
    '0701-E-06': { label: '氨精馏冷却器2', devices: [] },
    '0701-V-02': {
      label: '氨精馏回流分离器',
      devices: ['07LIC-01103', '07PI-0105', '07FI-01107', '07P0105', '07SI-01P05', '07XV-01117', '07XV-01119'],
    },
  },
  '脱色酸化': {
    '0702-R-02': {
      label: '一钠盐脱色釜',
      devices: [
        '07TIC-02103', '07TI-02101', '07TI-02102', '07LIC-02101', '07AIC-02101',
        '07FI-02102', '07FI-02104', '07FI-02106', '07FI-06007', '07LI-02105',
        '07AG0201', '07P0201', '07SI-02P01', '07XV-02101', '07XV-02102',
        '0702ac-001', '0702pH-001', '0702time-001',
      ],
    },
    '0702-E-03': { label: '一钠盐加热器', devices: ['07TI-02104', '07FI-02103'] },
    '0702-FB-01': { label: '固定床', devices: [] },
    '0702-T-01': { label: '一钠盐储槽', devices: ['07LI-02302', '07TIC-02303', '07FIC-02302', '07P0202'] },
    '0702-R-03': {
      label: '酸化反应器',
      devices: [
        '07TIC-02301', '07LI-02301', '07PI-02301', '07AIC-02302', '07FI-08105', '07FI-02105',
        '07P0203', '07SI-02P03', '07P0204', '07XV-02303', '07XV-02304', '07TIC-02302',
      ],
    },
    '0702-E-02': { label: '酸化换热器', devices: ['07TI-02302', '07TI-05003', '07TI-05004', '07FI-02303', '07P0205'] },
    '0702-V-01': { label: '酸化出料缓存罐', devices: ['07LIC-02303', '07FI-02302', '07FIC-03101', '07AG0202', '07P0206'] },
  },
  '冷析过滤': {
    '0703-CR-01': {
      label: 'IDA冷析结晶器',
      devices: [
        '07TIC-03101', '07TI-03102', '07AIC-03101', '07FIC-03103',
        '07P0301', '07SI-03P01', '07P0303', '07P03031', '07SI-03P03',
        '0703ac-001', '0703ac-002', '0703ac-003', '0703ac-004', '0703ac-005', '0703ac-006', '0703ac-007',
        '0703pH-001', '0703pH-002', '0703slr-001', '0703time-001',
      ],
    },
    '0703-E-01': { label: 'IDA结晶外冷器', devices: ['07TI-03103'] },
    '0704-T-01': { label: 'IDA母液桶', devices: ['07LI-03101', '07AG0401', '07P0408'] },
    '0704-FLT-01': { label: 'IDA过滤系统', devices: [] },
    '0702-T-03': { label: 'IDA浆料罐', devices: ['07LI-02401', '07AG0203', '07SI-02AG03'] },
    '0704-T-06': { label: 'IDA酸化滤液罐', devices: ['07AG0402', '07SI-04AG02'] },
    '0702-T-03-CLEAR': { label: 'IDA清液罐', devices: [] },
  },
  '除盐酸析': {
    '0705-CR-01': {
      label: '除盐结晶分离器',
      devices: [
        '07PIC-05102', '07TI-05105', '07TI-05106', '07LIC-05104', '07FIC-05101',
        '07P0501', '07SI-05P01', '07P0502', '07SI-05P02',
        '0705ac-001', '0705ac-002', '0705ac-003', '0705ac-004', '0705ac-005', '0705ac-006',
        '0705ac-007', '0705ac-008', '0705ac-009', '0705ac-010', '0705ac-011',
        '0705pH-001', '0705slr-001',
      ],
    },
    '0705-E-01': { label: '蒸发除盐加热器', devices: ['07PI-05101', '07FIC-05106'] },
    '0705-T-02': { label: '蒸汽冷凝液罐（加热器侧）', devices: ['07LIC-05102', '07P0504', '07SI-05P04'] },
    '0705-E-05': { label: '蒸发除盐冷凝器', devices: ['07TI-05101'] },
    '0705-T-03': { label: '蒸汽冷凝液罐（冷凝器侧）', devices: ['07LIC-05101', '07FI-05102', '07P0505', '07SI-05P05', '07FIQ-05102'] },
    '0705-T-04': { label: '真空泵工作液罐', devices: ['07P0506'] },
    '0705-E-06': { label: '真空工作液板换', devices: ['07TI-05102'] },
    '0706-X-01': {
      label: '酸析HCl吸收器',
      devices: [
        '07PI-06101', '07FIC-06101', '07FIC-05103', '07XV-06101', '07SI-06P03A', '07P0603',
        '0706fq-001', '0706fq-002', '0706fq-003', '0706times-001',
      ],
    },
    '0706-CR-01': {
      label: '酸析结晶器',
      devices: [
        '07LI-06102', '07TIC-06103', '07FIC-06108',
        '07P0602A', '07P0602B', '07SI-06P02A', '07SI-06P02', '07P0604', '07SI-06P04',
        '07AG0601', '07SI-06AG01',
        '0706ac-001', '0706ac-002', '0706ac-003', '0706ac-004', '0706ac-005',
        '0706slr-001', '0706slr-002', '0706wt-001',
      ],
    },
    '0706-E-03A': { label: '酸析结晶外冷器A', devices: [] },
    '0706-E-03B': { label: '酸析结晶外冷器B', devices: [] },
  },
  '除盐淘洗': {
    '0706-V-01': {
      label: '稠厚器',
      devices: ['07TI-06001', '07LIC-06103', '07FIC-06001', '07FIC-06003', '07FIC-06004', '07FIC-06005', '07AG06001', '07SI-06AG001'],
    },
    '0706-V-02': { label: '出料缓存罐', devices: ['07LIC-06001', '07AG06002', '07SI-06AG03', '07P06005', '07SI-06P005'] },
    '0706-T-01-CLEAR': { label: '酸析清液罐', devices: ['07LI-06002', '07SI-06AG002', '07P06007', '07SI-06P007'] },
    '0705-T-05': { label: '除盐浆料罐', devices: ['07LI-06201', '07AG0503', '07SI-05AG03'] },
    '0707-F-01': { label: '除盐过滤机', devices: [] },
    '0707-T-05': { label: '除盐滤液罐', devices: ['07LI-07201', '07AG0701', '07SI-07AG01'] },
    '0707-T-06': { label: '除盐清液罐', devices: ['07LI-07202'] },
  },
  '二乙酸输送': {
    '71EA0501': {
      label: '真空单锥干燥机',
      devices: ['0708ac-030', '0708ac-031', '0708eq-005', '0708wt-008', '0708wt-009', '0708wt-010', '07AI-SPZ'],
    },
    '71EA0501-FEED': { label: '喂料破块输送单元', devices: [] },
  },
  '配料缩合': {
    '0708-V-05': {
      label: '亚磷酸储槽',
      devices: [
        '07LI-08102', '07LI-08302', '07TI-08302', '07PI-0806', '07PI-0807', '07TI-08102', '07FIC-08102',
        '07P0802A', '07P0802B', '07SI-08P02A', '07SI-08P02B', '07SI-08AG02', '07SI-08P07',
        '07XV-08106', '07XV-08101', '0708fq-001', '0708fq-002', '0708wt-003',
      ],
    },
    '0708-V-01': {
      label: '缩合IDA溶解槽',
      devices: [
        '07LIC-08101', '07TIC-08104', '07PI-0809', '07TI-08101', '07TI-08103',
        '07FIC-08101', '07FIC-08103', '07FI-08104', '07AIC-08101',
        '07AG0801', '07P0801', '07SI-08P01',
        '07XV-08102', '07XV-08103', '07XV-08104', '07XV-08110', '07XV-08114', '07XV-08115',
        '0708ac-001', '0708ac-002', '0708ac-003', '0708ac-004', '0708ac-005',
        '0708fq-003', '0708mr-005', '0708wt-004', '0708wt-006', '0708wt-007',
      ],
    },
    '0708-E-02': { label: '缩合配料加热器', devices: [] },
    '0708-V-02': {
      label: '配酸溶解储槽',
      devices: [
        '07LI-08103', '07LI-04202', '07PI-0810', '07FIC-08202',
        '07AI-40049', '07AI-40053', '07AI-40055',
        '07P0804', '07SI-08P04', '07XV-08105', '07XV-08111', '07XV-08112',
        '0708ac-006', '0708ac-007', '0708ac-008', '0708ac-009', '0708ac-010',
        '0708ac-011', '0708ac-012', '0708ac-013', '0708ac-014', '0708ac-015',
        '0708ac-016', '0708ac-017', '0708ac-018', '0708ac-019', '0708ac-020',
        '0708ac-021', '0708ac-022', '0708ac-023', '0708ac-024', '0708ac-025',
        '0708ac-026', '0708ac-027', '0708ac-028', '0708ac-029',
        '0708ac-0027', '0708ac-0028', '0708rho-001', '0708rho-002',
      ],
    },
    '0708-V-03': {
      label: '甲醛缓冲罐',
      devices: [
        '07LI-08001', '07LI-08301', '07TIC-08301', '07PI-0808', '07TI-0806',
        '07FI-08205', '07FIC-08206', '07FIC-08203',
        '07P0302', '07AG0802', '07P0806', '07P0807',
        '07XV-0801', '07XV-08107', '07XV-08108', '07XV-08116',
      ],
    },
    '0708-E-01': {
      label: '缩合换热器',
      devices: ['07TI-0807', '07TI-0808', '07TI-08203', '07PI-08201', '07FI-08201', '07TV-08204', '07TV-08206'],
    },
    '0708-T-01': { label: '蒸汽冷凝液罐', devices: ['07LI-08201', '07PI-0811', '07P0803', '07SI-08P03'] },
    '0708-R-01': { label: '缩合管式反应器', devices: ['07XV-08117', '07XV-08118'] },
    '0708-R-02': {
      label: '缩合反应结晶器',
      devices: [
        '07TIC-08205', '07TI-08206', '07PI-08202', '07LI-08202', '07FIC-09201',
        '07PI-0812', '07SI-08P05', '07XV-08119', '07XV-08121', '07XV-08122',
        '0708slr-001', '0708time-001', '0708times-001',
      ],
    },
  },
  '蒸发过滤': {
    '0709-CR-01': {
      label: '双甘膦闪蒸器',
      devices: [
        '07TI-09201', '07TI-09202', '07TI-09203', '07PIC-09201', '07LIC-09201', '07FV-09201', '07FI-09207',
        '07P0905', '07SI-09P05', '07P0902', '07SI-09P02', '07SIC-09P02',
        '0709slr-001', '0709time-001',
        '0709ac-001', '0709ac-002', '0709ac-003', '0709ac-004', '0709ac-005', '0709ac-006', '0709ac-007', '0709ac-008',
      ],
    },
    '0709-E-01': { label: '双甘膦蒸发加热器', devices: ['07PI-09202', '07PI-05003', '07PI-05004', '07FIC-09202', '07TI-09207'] },
    '0709-T-01': { label: '蒸汽冷凝液罐', devices: [] },
    '0709-CR-02': {
      label: '双甘膦蒸发结晶器',
      devices: [
        '07PIC-09203', '07TI-09204', '07TI-09205', '07P0901', '07SI-09P01', '07P0903',
        '0709slr-002', '0709time-002',
        '0709ac-009', '0709ac-010', '0709ac-011', '0709ac-012', '0709ac-013', '0709ac-014', '0709ac-015', '0709ac-016',
      ],
    },
    '0709-E-04': { label: '蒸发冷凝器（含真空机组07K0901）', devices: ['07LI-09204', '07LIC-09202', '07K0901', '07P0906', '07SI-09P06'] },
    '0709-T-04': { label: '双甘膦稠厚浆料罐', devices: ['07LI-09301', '07AG0903', '07SI-09AG03', '07XV-08113', '0709slr-003', '0709time-003'] },
    '0709-FLT-01': { label: '真空带式过滤机', devices: ['0709ac-017', '0709ac-018', '0709ac-019', '0709ac-020', '0709ac-021'] },
    '0709-T-04-FILTRATE': { label: '双甘膦滤液罐', devices: ['07LI-11201', '07AG1101', '07SI-11AG01', '07P0805'] },
    '0712-R-01': { label: '双甘膦母液脱色釜', devices: ['07LI-12101', '07FI-12102', '07SI-02AP02'] },
  },
  '尾气处理': {
    '0713-V-01': {
      label: '稀酸吸收反应器',
      devices: [
        '07LI-13101', '07PI-13101', '07TI-13101', '07TI-13102', '07FI-13101', '07FI-13102',
        '07P1301', '07SI-13P01', '0713ac-001', '0713ac-002', '0713ac-003',
      ],
    },
    '0713-T-AMMONIA': {
      label: '氨尾气吸收塔与稀氨水循环系统',
      devices: ['07PI-1301', '07PI-1302', '07PI-1303', '07PI-13038', '07LI-13001', '07P1303', '07P1304'],
    },
    '0713-T-WASH': {
      label: '水洗塔与碱洗塔尾气系统',
      devices: [
        '07PI-13026', '07PI-13028', '07PI-13037', '07LI-13006', '07LIC-13007',
        '07TI-13010', '07TI-13012',
        '15K08002', '15SI-08K002', '15P08002', '15P08003',
        '013ac-001', '013ac-002', '013ac-003', '013ac-004',
      ],
    },
  },
}

/** 工序间横向物料流与回流闭环（Feeds 关系）。 */
const PROCESS_FEEDS = [
  ['水合精馏', '脱色酸化'],
  ['脱色酸化', '冷析过滤'],
  ['冷析过滤', '除盐酸析'],
  ['除盐酸析', '除盐淘洗'],
  ['除盐酸析', '脱色酸化'], // 酸析溢流回流
  ['除盐淘洗', '除盐酸析'], // 除盐清液回流
  ['冷析过滤', '二乙酸输送'],
  ['二乙酸输送', '配料缩合'],
  ['配料缩合', '蒸发过滤'],
  ['蒸发过滤', '配料缩合'], // 双甘膦母液回流
]

/** 顺手修正现场误设的 Device Profile 与错贴 label。 */
const DEVICE_METADATA_FIXES = [
  { name: '07AIC-02101', targetProfile: '成分分析' },
  { name: '07XV-02303', targetProfile: '开关阀' },
  { name: '07AI-40120', targetProfile: '流量' },
  { name: '07AI-40122', targetProfile: '流量' },
  { name: '07AI-SPZ', targetProfile: '手填录入' },
  { name: '07TI-05002', label: '冷冻水总管温度' },
]

class TbClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl
    this.token = ''
  }

  async login(username, password) {
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    if (!res.ok) throw new Error(`ThingsBoard login failed (${res.status}): ${await res.text()}`)
    const data = await res.json()
    this.token = data.token
  }

  async req(path, init = {}) {
    const headers = {
      'X-Authorization': `Bearer ${this.token}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    }
    const res = await fetch(`${this.baseUrl}/api${path}`, { ...init, headers })
    if (!res.ok) throw new Error(`TB ${init.method || 'GET'} ${path} -> ${res.status}: ${await res.text()}`)
    if (res.status === 204) return null
    const text = await res.text()
    return text ? JSON.parse(text) : null
  }

  async listAll(pathBase) {
    const out = []
    let page = 0
    while (true) {
      const sep = pathBase.includes('?') ? '&' : '?'
      const data = await this.req(`${pathBase}${sep}pageSize=200&page=${page}`)
      out.push(...data.data)
      if (!data.hasNext) break
      page++
    }
    return out
  }

  async ensureRelation(fromType, fromId, toType, toId, type = 'Contains') {
    if (!APPLY) return
    await this.req('/relation', {
      method: 'POST',
      body: JSON.stringify({
        from: { entityType: fromType, id: fromId },
        to: { entityType: toType, id: toId },
        type,
        typeGroup: 'COMMON',
      }),
    })
  }
}

async function main() {
  if (!TB_PASSWORD) {
    console.error('请通过环境变量 TB_PASSWORD 提供 ThingsBoard 租户管理员密码。')
    process.exit(2)
  }

  const tb = new TbClient(TB_URL)
  await tb.login(TB_USERNAME, TB_PASSWORD)
  console.log(`已登录 ThingsBoard (${TB_URL})，模式: ${APPLY ? 'APPLY（实际写入）' : 'DRY-RUN（仅预览）'}`)

  const assetProfiles = await tb.listAll('/assetProfiles')
  const deviceProfiles = await tb.listAll('/deviceProfiles')
  const assets = await tb.listAll('/tenant/assets')
  const devices = await tb.listAll('/tenant/devices')

  const apByName = new Map(assetProfiles.map(p => [p.name, p]))
  const dpByName = new Map(deviceProfiles.map(p => [p.name, p]))
  const assetByName = new Map(assets.map(a => [a.name, a]))
  const deviceByName = new Map(devices.map(d => [d.name, d]))

  const stats = {
    createdAssetProfiles: 0,
    createdAssets: 0,
    updatedAssets: 0,
    relationsPlanned: 0,
    deviceFixes: 0,
    deletedScadaEquipment: 0,
    deletedZeroTsValves: 0,
  }

  // 1. 确保 Asset Profile `设备` 存在
  let eqProfile = apByName.get(EQUIPMENT_PROFILE_NAME)
  if (!eqProfile) {
    console.log(`[PLAN] 创建 Asset Profile: ${EQUIPMENT_PROFILE_NAME}`)
    stats.createdAssetProfiles++
    if (APPLY) {
      eqProfile = await tb.req('/assetProfile', {
        method: 'POST',
        body: JSON.stringify({ name: EQUIPMENT_PROFILE_NAME, description: '工艺主设备资产档案' }),
      })
      apByName.set(eqProfile.name, eqProfile)
    }
  }
  const procProfile = apByName.get(PROCESS_PROFILE_NAME)
  if (!procProfile) throw new Error(`缺少现有 Asset Profile: ${PROCESS_PROFILE_NAME}`)

  // 2. 接通 工厂 -> 产线
  const plant = assetByName.get(PLANT_NAME)
  if (!plant) throw new Error(`缺少工厂 Asset: ${PLANT_NAME}`)
  for (const lineName of LINE_NAMES) {
    const line = assetByName.get(lineName)
    if (!line) throw new Error(`缺少产线 Asset: ${lineName}`)
    stats.relationsPlanned++
    await tb.ensureRelation('ASSET', plant.id.id, 'ASSET', line.id.id, 'Contains')
  }
  const pmidaLine = assetByName.get(PMIDA_LINE_NAME)

  // 3. 确保 10 个工序 Asset 存在并挂在 双甘膦中试产线 下
  const processAssets = new Map()
  for (const procName of Object.keys(HIERARCHY)) {
    let proc = assetByName.get(procName)
    if (!proc) {
      console.log(`[PLAN] 创建工序 Asset: ${procName}`)
      stats.createdAssets++
      if (APPLY) {
        proc = await tb.req('/asset', {
          method: 'POST',
          body: JSON.stringify({
            name: procName,
            label: procName,
            type: PROCESS_PROFILE_NAME,
            assetProfileId: procProfile.id,
          }),
        })
        assetByName.set(proc.name, proc)
      }
    }
    if (proc) processAssets.set(procName, proc)
    stats.relationsPlanned++
    if (APPLY && proc) {
      await tb.ensureRelation('ASSET', pmidaLine.id.id, 'ASSET', proc.id.id, 'Contains')
    }
  }

  // 4. 创建/确保 66 台设备 Asset，并建立 Process -> Equipment 与 Equipment -> Device 的 Contains 关系
  const missingDevices = []
  for (const [procName, eqMap] of Object.entries(HIERARCHY)) {
    const proc = processAssets.get(procName)
    for (const [eqName, info] of Object.entries(eqMap)) {
      let eq = assetByName.get(eqName)
      if (!eq) {
        console.log(`[PLAN] 创建设备 Asset: ${eqName} (${info.label}) -> 工序 ${procName}`)
        stats.createdAssets++
        if (APPLY) {
          eq = await tb.req('/asset', {
            method: 'POST',
            body: JSON.stringify({
              name: eqName,
              label: info.label,
              type: EQUIPMENT_PROFILE_NAME,
              assetProfileId: eqProfile.id,
            }),
          })
          assetByName.set(eq.name, eq)
        }
      } else if (eq.label !== info.label) {
        console.log(`[PLAN] 更新设备 Asset label: ${eqName}: ${eq.label} -> ${info.label}`)
        stats.updatedAssets++
        if (APPLY) {
          eq = await tb.req('/asset', {
            method: 'POST',
            body: JSON.stringify({ ...eq, label: info.label }),
          })
          assetByName.set(eq.name, eq)
        }
      }

      stats.relationsPlanned++
      if (APPLY && proc && eq) {
        await tb.ensureRelation('ASSET', proc.id.id, 'ASSET', eq.id.id, 'Contains')
      }

      for (const devName of info.devices) {
        const dev = deviceByName.get(devName)
        if (!dev) {
          missingDevices.push(`${procName}/${eqName}/${devName}`)
          continue
        }
        stats.relationsPlanned++
        if (APPLY && eq) {
          await tb.ensureRelation('ASSET', eq.id.id, 'DEVICE', dev.id.id, 'Contains')
        }
      }
    }
  }

  if (missingDevices.length > 0) {
    throw new Error(`发现 ${missingDevices.length} 个映射设备在 ThingsBoard 中不存在:\n${missingDevices.join('\n')}`)
  }

  // 5. 建立工序间横向 Feeds 关系
  for (const [fromProc, toProc] of PROCESS_FEEDS) {
    const fromA = processAssets.get(fromProc)
    const toA = processAssets.get(toProc)
    stats.relationsPlanned++
    if (APPLY && fromA && toA) {
      await tb.ensureRelation('ASSET', fromA.id.id, 'ASSET', toA.id.id, 'Feeds')
    }
  }

  // 6. 修正误设 Device Profile 与错贴 label
  for (const fix of DEVICE_METADATA_FIXES) {
    const dev = deviceByName.get(fix.name)
    if (!dev) continue
    const next = { ...dev }
    let changed = false
    if (fix.targetProfile) {
      const dp = dpByName.get(fix.targetProfile)
      if (!dp) throw new Error(`找不到目标 Device Profile: ${fix.targetProfile}`)
      if (dev.type !== dp.name || dev.deviceProfileId?.id !== dp.id.id) {
        next.type = dp.name
        next.deviceProfileId = dp.id
        changed = true
      }
    }
    if (fix.label && dev.label !== fix.label) {
      next.label = fix.label
      changed = true
    }
    if (changed) {
      console.log(`[PLAN] 修正 Device 元数据: ${fix.name} -> ${JSON.stringify(fix)}`)
      stats.deviceFixes++
      if (APPLY) {
        await tb.req('/device', { method: 'POST', body: JSON.stringify(next) })
      }
    }
  }

  // 7. 清理 41 个 0 遥测 scada_equipment 与 39 个 0 遥测 07* scada_valve（二次核验 0 遥测后再删）
  if (!SKIP_DELETE) {
    const eqPlaceholders = devices.filter(d => d.type === 'scada_equipment')
    const valveCandidates = devices.filter(d => d.type === 'scada_valve' && d.name.startsWith('07'))

    for (const dev of eqPlaceholders) {
      const keys = await tb.req(`/plugins/telemetry/DEVICE/${dev.id.id}/keys/timeseries`)
      if (keys.length > 0) {
        console.warn(`[SKIP] scada_equipment ${dev.name} 存在遥测键 [${keys.join(',')}], 跳过删除`)
        continue
      }
      console.log(`[PLAN] 删除 0 遥测 scada_equipment Device: ${dev.name}`)
      stats.deletedScadaEquipment++
      if (APPLY) await tb.req(`/device/${dev.id.id}`, { method: 'DELETE' })
    }

    for (const dev of valveCandidates) {
      const keys = await tb.req(`/plugins/telemetry/DEVICE/${dev.id.id}/keys/timeseries`)
      if (keys.length > 0) continue
      console.log(`[PLAN] 删除 0 遥测 07* scada_valve Device: ${dev.name}`)
      stats.deletedZeroTsValves++
      if (APPLY) await tb.req(`/device/${dev.id.id}`, { method: 'DELETE' })
    }
  }

  console.log('\n=== 执行汇总 ===')
  console.log(JSON.stringify(stats, null, 2))
  if (!APPLY) {
    console.log('\n当前为 DRY-RUN 预览模式，未修改任何数据。确认无误后加 --apply 执行。')
  }
}

await main()
