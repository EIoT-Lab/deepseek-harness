/** Shared PMIDA pilot line domain catalog for EIoT OS V4 panels. */
import type { ThingsBoardHomeKey } from './locales.ts'

export type AgentCategory = 'agentLine' | 'agentProcess' | 'agentEquipment'
export type EquipmentType = 'agentReactor' | 'agentTower' | 'agentExchanger' | 'agentPump' | 'agentTank' | 'agentFilter'

export interface AgentRecord {
  readonly id: string
  readonly category: AgentCategory
  readonly nameKey: ThingsBoardHomeKey
  readonly descKey: ThingsBoardHomeKey
  readonly preset: string
  readonly presetVersion: string
  readonly statusKey: ThingsBoardHomeKey
  readonly processUnit: string
  readonly targetGoal: string
  readonly equipmentRefs: readonly string[]
  readonly linkedCount: number
  readonly runCount: number
  readonly openEvents: number
  readonly uptime: string
  readonly stability: string
  readonly conclusion: string
  readonly latestSummaryKey?: ThingsBoardHomeKey
  readonly type?: EquipmentType
  readonly temperature?: true
  readonly revision: number
  readonly skills: readonly string[]
  readonly tools: readonly string[]
  readonly knowledge: readonly ThingsBoardHomeKey[]
}

export const AGENT_CATALOG: readonly AgentRecord[] = [
  {
    id: 'agent-pmida-line',
    category: 'agentLine',
    nameKey: 'pmidaLineName',
    descKey: 'pmidaLineDesc',
    preset: 'hydration-distillation-preset',
    presetVersion: 'v1.3.0',
    statusKey: 'statusRunning',
    processUnit: '07-PMIDA · 双甘膦中试产线',
    targetGoal: '全流程稳定运行，关键釜温 80.0–84.0 °C，碱腈比 2.24 ± 0.05',
    equipmentRefs: ['0701-R-01', '0701-R-03', '0702-R-02', '0703-CR-01', '0708-R-01', '0709-CR-02'],
    linkedCount: 10,
    runCount: 18,
    openEvents: 2,
    uptime: '3 h 42 min',
    stability: '94.2%',
    conclusion: '0701-R-01 存在短时温升波动',
    latestSummaryKey: 'pmidaLineSummary',
    revision: 4,
    skills: ['反应温度异常诊断 v1.0.0', '时序趋势分析 v1.2.1', '工艺偏差分析 v1.2.0', '知识检索方法 v1.3.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search', 'Report Generator'],
    knowledge: ['kbSop', 'kbCases', 'kbReports'],
  },
  {
    id: 'agent-hydration-line',
    category: 'agentLine',
    nameKey: 'lineHydration',
    descKey: 'lineHydrationDesc',
    preset: 'process-optimization-preset',
    presetVersion: 'v1.1.0',
    statusKey: 'statusRunning',
    processUnit: '07-P12 · 水合精馏',
    targetGoal: '稳定控制水合温升与碱解精馏塔顶压差，降低换热结垢损耗',
    equipmentRefs: ['0701-R-01', '0701-E-02A', '0701-R-03', '0701-E-03'],
    linkedCount: 4,
    runCount: 12,
    openEvents: 1,
    uptime: '6 h 15 min',
    stability: '92.0%',
    conclusion: '0708-E-01 换热效率小幅下降',
    latestSummaryKey: 'pmidaPilotSummary',
    revision: 2,
    skills: ['时序趋势分析 v1.2.1', '设备健康评估 v1.1.0', '工艺偏差分析 v1.2.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    knowledge: ['kbSop', 'kbMaint'],
  },
  {
    id: 'agent-proc-hydration',
    category: 'agentProcess',
    nameKey: 'processHydration',
    descKey: 'processHydrationDesc',
    preset: 'hydration-distillation-preset',
    presetVersion: 'v1.3.0',
    statusKey: 'statusRunning',
    processUnit: '07-P12 · 水合精馏',
    targetGoal: '控制水合釜温度与碱解精馏塔塔釜液位平稳',
    equipmentRefs: ['0701-R-01', '0701-E-02A', '0701-R-03', '0701-V-02'],
    linkedCount: 9,
    runCount: 14,
    openEvents: 1,
    uptime: '5 h 10 min',
    stability: '93.5%',
    conclusion: '运行正常，持续关注 07TIC-01101',
    revision: 3,
    skills: ['反应温度异常诊断 v1.0.0', '时序趋势分析 v1.2.1', '工艺偏差分析 v1.2.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    knowledge: ['kbSop', 'kbCases'],
  },
  {
    id: 'agent-proc-acid',
    category: 'agentProcess',
    nameKey: 'processAcid',
    descKey: 'processAcidDesc',
    preset: 'decolorization-acidification',
    presetVersion: 'v1.0.4',
    statusKey: 'statusRunning',
    processUnit: '07-P13 · 脱色酸化',
    targetGoal: '维持脱色釜 pH 6.3–6.6，酸化终点 pH 1.8–2.0',
    equipmentRefs: ['0702-R-02', '0702-T-01', '0702-R-03', '0702-V-01'],
    linkedCount: 7,
    runCount: 9,
    openEvents: 0,
    uptime: '8 h 20 min',
    stability: '96.1%',
    conclusion: 'pH 与脱色透光率稳定',
    revision: 2,
    skills: ['时序趋势分析 v1.2.1', '工艺偏差分析 v1.2.0'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
    knowledge: ['kbSop'],
  },
  {
    id: 'agent-proc-cold',
    category: 'agentProcess',
    nameKey: 'processCold',
    descKey: 'processColdDesc',
    preset: 'cold-crystallization-filtration',
    presetVersion: 'v1.1.0',
    statusKey: 'statusRunning',
    processUnit: '07-P14 · 冷析过滤',
    targetGoal: '控制冷析结晶温度 5.0–7.0 °C，确保 IDA 固液比达标',
    equipmentRefs: ['0703-CR-01', '0703-E-01', '0704-T-01', '0702-T-03'],
    linkedCount: 7,
    runCount: 7,
    openEvents: 0,
    uptime: '4 h 50 min',
    stability: '95.4%',
    conclusion: '冷析外冷温差正常',
    revision: 1,
    skills: ['时序趋势分析 v1.2.1', '设备健康评估 v1.1.0'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
    knowledge: ['kbSop', 'kbMaint'],
  },
  {
    id: 'agent-proc-salt',
    category: 'agentProcess',
    nameKey: 'processSalt',
    descKey: 'processSaltDesc',
    preset: 'hcl-removal-precipitation',
    presetVersion: 'v1.0.2',
    statusKey: 'statusRunning',
    processUnit: '07-P21 · 除盐酸析',
    targetGoal: '稳定除盐真空度 -70 kPa 与酸析结晶温度 40 °C',
    equipmentRefs: ['0705-CR-01', '0705-E-01', '0706-CR-01', '0706-X-01'],
    linkedCount: 11,
    runCount: 6,
    openEvents: 0,
    uptime: '7 h 05 min',
    stability: '94.8%',
    conclusion: '真空度与蒸汽耗量正常',
    revision: 1,
    skills: ['工艺偏差分析 v1.2.0', '设备健康评估 v1.1.0'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
    knowledge: ['kbSop'],
  },
  {
    id: 'agent-proc-charging',
    category: 'agentProcess',
    nameKey: 'processCharging',
    descKey: 'processChargingDesc',
    preset: 'charging-condensation',
    presetVersion: 'v1.2.0',
    statusKey: 'statusRunning',
    processUnit: '07-P32 · 配料缩合',
    targetGoal: '控制缩合管式反应器 119.5 ± 1.0 °C 与配酸亚磷酸配比',
    equipmentRefs: ['0708-V-01', '0708-V-02', '0708-R-01', '0708-R-02'],
    linkedCount: 9,
    runCount: 11,
    openEvents: 1,
    uptime: '9 h 12 min',
    stability: '91.6%',
    conclusion: '关注 0708-E-01 换热效率',
    revision: 3,
    skills: ['反应温度异常诊断 v1.0.0', '工艺偏差分析 v1.2.0', '知识检索方法 v1.3.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    knowledge: ['kbSop', 'kbCases'],
  },
  {
    id: 'agent-proc-evaporation',
    category: 'agentProcess',
    nameKey: 'processEvaporation',
    descKey: 'processEvaporationDesc',
    preset: 'evaporation-filtration',
    presetVersion: 'v1.1.0',
    statusKey: 'statusRunning',
    processUnit: '07-P33 · 蒸发过滤',
    targetGoal: '稳定闪蒸压降与蒸发结晶器真空度 -68 kPa',
    equipmentRefs: ['0709-CR-01', '0709-CR-02', '0709-T-04', '0709-FLT-01'],
    linkedCount: 9,
    runCount: 5,
    openEvents: 0,
    uptime: '6 h 30 min',
    stability: '95.8%',
    conclusion: '蒸发过滤与母液回用正常',
    revision: 1,
    skills: ['时序趋势分析 v1.2.1', '设备健康评估 v1.1.0'],
    tools: ['ThingsBoard Query', 'Report Generator'],
    knowledge: ['kbSop', 'kbReports'],
  },
  {
    id: 'agent-eq-r01',
    category: 'agentEquipment',
    nameKey: 'eqR01Name',
    descKey: 'equipmentR01Desc',
    preset: 'hydration-distillation-preset',
    presetVersion: 'v1.3.0',
    statusKey: 'statusRunning',
    processUnit: '07-P12 · 水合精馏',
    targetGoal: '釜温 07TIC-01101 稳定在 40.0 ± 1.5 °C，液位 07LIC-01101 45–55%',
    equipmentRefs: ['0701-R-01'],
    linkedCount: 1,
    runCount: 16,
    openEvents: 1,
    uptime: '12 h 04 min',
    stability: '92.0%',
    conclusion: '已接入 ThingsBoard 实时温度测点',
    type: 'agentReactor',
    temperature: true,
    revision: 5,
    skills: ['反应温度异常诊断 v1.0.0', '时序趋势分析 v1.2.1', '知识检索方法 v1.3.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    knowledge: ['kbSop', 'kbMaint', 'kbCases'],
  },
  {
    id: 'agent-eq-r03',
    category: 'agentEquipment',
    nameKey: 'eqR03Name',
    descKey: 'equipmentT01Desc',
    preset: 'hydration-distillation-preset',
    presetVersion: 'v1.3.0',
    statusKey: 'statusRunning',
    processUnit: '07-P12 · 水合精馏',
    targetGoal: '塔顶压力 07PIC-01105 保持 -15 kPa，塔釜温度 101 °C',
    equipmentRefs: ['0701-R-03'],
    linkedCount: 1,
    runCount: 8,
    openEvents: 0,
    uptime: '12 h 04 min',
    stability: '95.1%',
    conclusion: '塔板温差分布正常',
    type: 'agentTower',
    revision: 2,
    skills: ['时序趋势分析 v1.2.1', '工艺偏差分析 v1.2.0'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
    knowledge: ['kbSop'],
  },
  {
    id: 'agent-eq-r02',
    category: 'agentEquipment',
    nameKey: 'eqR02Name',
    descKey: 'processAcidDesc',
    preset: 'equipment-diagnosis-preset',
    presetVersion: 'v1.2.1',
    statusKey: 'statusRunning',
    processUnit: '07-P13 · 脱色酸化',
    targetGoal: '脱色釜温 85 °C、液位 65%、pH 6.37 稳定',
    equipmentRefs: ['0702-R-02'],
    linkedCount: 1,
    runCount: 6,
    openEvents: 0,
    uptime: '8 h 40 min',
    stability: '96.3%',
    conclusion: '脱色运行平稳',
    type: 'agentReactor',
    revision: 2,
    skills: ['设备健康评估 v1.1.0', '时序趋势分析 v1.2.1'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
    knowledge: ['kbMaint'],
  },
  {
    id: 'agent-eq-cond-r01',
    category: 'agentEquipment',
    nameKey: 'eqCondR01Name',
    descKey: 'processChargingDesc',
    preset: 'equipment-diagnosis-preset',
    presetVersion: 'v1.2.1',
    statusKey: 'statusRunning',
    processUnit: '07-P32 · 配料缩合',
    targetGoal: '反应温度 07TIC-08205 119.8 °C，压力 07PI-08202 467 kPa',
    equipmentRefs: ['0708-R-01'],
    linkedCount: 1,
    runCount: 9,
    openEvents: 1,
    uptime: '9 h 12 min',
    stability: '91.4%',
    conclusion: '上游换热温差略有抬升',
    type: 'agentExchanger',
    revision: 3,
    skills: ['反应温度异常诊断 v1.0.0', '设备健康评估 v1.1.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    knowledge: ['kbSop', 'kbCases'],
  },
]

export interface SkillItem {
  readonly id: string
  readonly nameKey: ThingsBoardHomeKey
  readonly descKey: ThingsBoardHomeKey
  readonly version: string
  readonly statusKey: ThingsBoardHomeKey
  readonly presetCount: number
  readonly evalScore: string
  readonly steps: readonly string[]
  readonly tools: readonly string[]
}

export const SKILL_CATALOG: readonly SkillItem[] = [
  {
    id: 'skill-temp-diag',
    nameKey: 'skillTempDiag',
    descKey: 'skillTempDiagDesc',
    version: 'v1.0.0',
    statusKey: 'statusPublished',
    presetCount: 6,
    evalScore: '4.7/5',
    steps: ['读取目标设备最近 24 小时温度、压力与流量曲线', '比对工艺目标上下限，定位温升拐点与持续时长', '联动上下游换热器/冷却水流量与碱腈比数据', '结合历史案例库输出根因判断与可执行处置建议'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
  },
  {
    id: 'skill-ts-trend',
    nameKey: 'skillTsTrend',
    descKey: 'skillTsTrendDesc',
    version: 'v1.2.1',
    statusKey: 'statusPublished',
    presetCount: 5,
    evalScore: '4.8/5',
    steps: ['拉取指定窗口的 ThingsBoard 聚合时序', '剔除仪表坏值（如 -3402823）并检测漂移斜率', '计算波动标准差、峰谷值与相关性矩阵'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
  },
  {
    id: 'skill-health',
    nameKey: 'skillHealth',
    descKey: 'skillHealthDesc',
    version: 'v1.1.0',
    statusKey: 'statusPublished',
    presetCount: 4,
    evalScore: '4.6/5',
    steps: ['汇总泵/搅拌变频反馈与进出口压差', '与基线效率曲线对比识别结垢或磨损趋势', '输出维护优先级建议'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
  },
  {
    id: 'skill-deviation',
    nameKey: 'skillDeviation',
    descKey: 'skillDeviationDesc',
    version: 'v1.2.0',
    statusKey: 'statusPublished',
    presetCount: 4,
    evalScore: '4.5/5',
    steps: ['比对实时配比、pH 与在线分析仪成分读数', '回溯上游工序 `Feeds` 关联设备来料变化', '给出工艺参数微调建议'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
  },
  {
    id: 'skill-kb',
    nameKey: 'skillKbMethod',
    descKey: 'skillKbMethodDesc',
    version: 'v1.3.0',
    statusKey: 'statusPublished',
    presetCount: 3,
    evalScore: '4.7/5',
    steps: ['按设备位号与异常现象构造检索词', '交叉比对 SOP 与历史故障案例库', '附带出处章节引用返回结论'],
    tools: ['Knowledge Search'],
  },
]

export interface ToolItem {
  readonly id: string
  readonly nameKey: ThingsBoardHomeKey
  readonly typeKey: ThingsBoardHomeKey
  readonly descKey: ThingsBoardHomeKey
  readonly version: string
  readonly statusKey: ThingsBoardHomeKey
  readonly skillCount: number
  readonly presetCount: number
  readonly schemaPreview: string
}

export const TOOL_CATALOG: readonly ToolItem[] = [
  {
    id: 'tool-tb-query',
    nameKey: 'toolTbQuery',
    typeKey: 'toolTbQueryType',
    descKey: 'toolTbQueryDesc',
    version: 'v1.4.2',
    statusKey: 'statusAvailable',
    skillCount: 6,
    presetCount: 4,
    schemaPreview: '{ entityType: "ASSET" | "DEVICE", entityId: uuid, keys: string[], windowHours: number }',
  },
  {
    id: 'tool-python',
    nameKey: 'toolPython',
    typeKey: 'toolPythonType',
    descKey: 'toolPythonDesc',
    version: 'v1.2.1',
    statusKey: 'statusAvailable',
    skillCount: 4,
    presetCount: 5,
    schemaPreview: '{ script: string, series: Array<{ ts: number, value: number }> }',
  },
  {
    id: 'tool-kb',
    nameKey: 'toolKnowledge',
    typeKey: 'toolKnowledgeType',
    descKey: 'toolKnowledgeDesc',
    version: 'v1.3.0',
    statusKey: 'statusAvailable',
    skillCount: 6,
    presetCount: 5,
    schemaPreview: '{ query: string, corpus?: string, topK?: number }',
  },
  {
    id: 'tool-report',
    nameKey: 'toolReport',
    typeKey: 'toolReportType',
    descKey: 'toolReportDesc',
    version: 'v1.1.0',
    statusKey: 'statusAvailable',
    skillCount: 3,
    presetCount: 4,
    schemaPreview: '{ title: string, findings: string[], format: "markdown" | "pdf" }',
  },
]

export interface PresetItem {
  readonly key: string
  readonly version: string
  readonly description: string
  readonly model: string
  readonly persona: string
  readonly skillCount: number
  readonly toolCount: number
  readonly statusKey: ThingsBoardHomeKey
  readonly agentCount: number
  readonly passRate: string
  readonly isTesting?: true
}

export const PRESET_CATALOG: readonly PresetItem[] = [
  {
    key: 'hydration-distillation-preset',
    version: 'v1.3.0',
    description: '用于水合与精馏工艺的运行分析、异常诊断与优化建议。',
    model: 'DeepSeek-V3',
    persona: '工艺分析专家',
    skillCount: 4,
    toolCount: 4,
    statusKey: 'statusPublished',
    agentCount: 6,
    passRate: '96.8%',
  },
  {
    key: 'equipment-diagnosis-preset',
    version: 'v1.2.1',
    description: '用于关键设备的运行状态监测、健康评估与故障诊断。',
    model: 'DeepSeek-V3',
    persona: '设备诊断专家',
    skillCount: 5,
    toolCount: 4,
    statusKey: 'statusPublished',
    agentCount: 8,
    passRate: '97.2%',
  },
  {
    key: 'process-optimization-preset',
    version: 'v1.1.0',
    description: '用于双甘膦全流程关键指标分析、瓶颈识别与优化建议。',
    model: 'DeepSeek-V3',
    persona: '工艺优化专家',
    skillCount: 4,
    toolCount: 3,
    statusKey: 'statusTesting',
    agentCount: 4,
    passRate: '80%',
    isTesting: true,
  },
  {
    key: 'reporting-preset',
    version: 'v1.2.0',
    description: '用于班次运行日报、异常分析报告与实验数据总结。',
    model: 'DeepSeek-V3',
    persona: '工业报告专家',
    skillCount: 3,
    toolCount: 3,
    statusKey: 'statusPublished',
    agentCount: 6,
    passRate: '98.5%',
  },
]

export interface KnowledgeBaseItem {
  readonly id: string
  readonly nameKey: ThingsBoardHomeKey
  readonly descKey: ThingsBoardHomeKey
  readonly docs: number
  readonly updatedAt: string
  readonly presetCount: number
  readonly sampleSnippet: string
  readonly sampleSource: string
}

export const KNOWLEDGE_CATALOG: readonly KnowledgeBaseItem[] = [
  {
    id: 'kb-sop',
    nameKey: 'kbSop',
    descKey: 'kbSopDesc',
    docs: 86,
    updatedAt: '2026-11-28',
    presetCount: 6,
    sampleSnippet: '水合反应温度持续升高时，优先核查 07FIC-01102 液碱配比、0701-E-02A 冷却水阀开度及 07P0101A/B 循环泵频率。',
    sampleSource: '工艺操作规程 / 水合精馏 SOP（第 4.2 节）',
  },
  {
    id: 'kb-maint',
    nameKey: 'kbMaint',
    descKey: 'kbMaintDesc',
    docs: 42,
    updatedAt: '2026-11-26',
    presetCount: 5,
    sampleSnippet: '换热器结垢会导致进出口温差逐步收窄，建议结合 07TI-0102/0103 与循环流量评估清洗周期。',
    sampleSource: '设备维护手册 / 换热器维护指南（第 3 章）',
  },
  {
    id: 'kb-cases',
    nameKey: 'kbCases',
    descKey: 'kbCasesDesc',
    docs: 128,
    updatedAt: '2026-11-25',
    presetCount: 6,
    sampleSnippet: '案例 0701-R-01-202604：负荷不变下釜温抬升 3.2°C，核查为外冷器循环水回水阀开度偏低导致换热能力下降。',
    sampleSource: '历史故障案例 / 案例 0701-R-01-202604',
  },
  {
    id: 'kb-reports',
    nameKey: 'kbReports',
    descKey: 'kbReportsDesc',
    docs: 57,
    updatedAt: '2026-11-22',
    presetCount: 3,
    sampleSnippet: '双甘膦母液回用比例控制在 18%–22% 时，缩合结晶收率与带滤机滤饼含水率综合最优。',
    sampleSource: '实验与分析报告 / 中试阶段总结',
  },
]

export interface TbEquipmentNode {
  readonly id: string
  readonly process: string
  readonly name: string
  readonly kind: string
  readonly agentName: string
  readonly preset: string
  readonly skills: string
  readonly points: readonly { readonly desc: string; readonly key: string; readonly unit: string; readonly value: string }[]
}

export const TB_PMIDA_TREE: readonly [TbEquipmentNode, ...TbEquipmentNode[]] = [
  {
    id: '0701-R-01',
    process: '水合精馏',
    name: '0701-R-01 水合反应釜',
    kind: '反应釜',
    agentName: '0701-R-01 水合反应釜 Agent',
    preset: 'hydration-distillation-preset v1.3.0',
    skills: '反应温度异常诊断、时序趋势分析、工艺偏差分析',
    points: [
      { desc: '水合釜温度', key: '07TIC-01101', unit: '°C', value: '40.02' },
      { desc: '水合釜压力', key: '07PI-01106', unit: 'kPa', value: '-0.27' },
      { desc: '水合釜液位', key: '07LIC-01101', unit: '%', value: '50.86' },
      { desc: '32% 碱液流量', key: '07FIC-01102', unit: 'kg/h', value: '69.08' },
      { desc: '脱盐水流量', key: '07FIC-01106', unit: 'kg/h', value: '48.24' },
      { desc: '水合搅拌频率', key: '07SI-01AG01', unit: 'Hz', value: '25.47' },
    ],
  },
  {
    id: '0701-R-03',
    process: '水合精馏',
    name: '0701-R-03 碱解反应精馏塔',
    kind: '精馏塔',
    agentName: '0701-R-03 碱解反应精馏塔 Agent',
    preset: 'hydration-distillation-preset v1.3.0',
    skills: '时序趋势分析、工艺偏差分析',
    points: [
      { desc: '精馏塔顶压力', key: '07PIC-01105', unit: 'kPa', value: '-15.32' },
      { desc: '精馏塔顶温度', key: '07TI-01108', unit: '°C', value: '81.59' },
      { desc: '精馏塔釜温度', key: '07TI-01104', unit: '°C', value: '101.11' },
      { desc: '精馏塔釜液位', key: '07LIC-01102', unit: '%', value: '49.8' },
      { desc: '二钠盐 IDA 含量', key: '07AI-40025', unit: '%', value: '28.36' },
    ],
  },
  {
    id: '0702-R-02',
    process: '脱色酸化',
    name: '0702-R-02 一钠盐脱色釜',
    kind: '反应釜',
    agentName: '0702-R-02 一钠盐脱色釜 Agent',
    preset: 'equipment-diagnosis-preset v1.2.1',
    skills: '设备健康评估、时序趋势分析',
    points: [
      { desc: '脱色釜温度', key: '07TIC-02103', unit: '°C', value: '85.15' },
      { desc: '脱色釜液位', key: '07LIC-02101', unit: '%', value: '64.8' },
      { desc: '脱色釜 pH', key: '07AIC-02101', unit: 'pH', value: '6.37' },
      { desc: '一钠盐输送泵频率', key: '07SI-02P01', unit: 'Hz', value: '28.82' },
    ],
  },
  {
    id: '0708-R-01',
    process: '配料缩合',
    name: '0708-R-01 缩合管式反应器',
    kind: '反应器',
    agentName: '配料缩合 Agent',
    preset: 'charging-condensation v1.2.0',
    skills: '反应温度异常诊断、工艺偏差分析',
    points: [
      { desc: '缩合反应温度', key: '07TIC-08205', unit: '°C', value: '119.89' },
      { desc: '缩合反应压力', key: '07PI-08202', unit: 'kPa', value: '467.41' },
      { desc: '配酸溶液流量', key: '07FIC-08202', unit: 'm³/h', value: '0.136' },
      { desc: '甲醛溶液流量', key: '07FIC-08203', unit: 'kg/h', value: '18.5' },
    ],
  },
  {
    id: '07-UTIL-HDR',
    process: '公用工程总管',
    name: '07-UTIL-HDR 公用工程总管网',
    kind: '公用工程',
    agentName: '双甘膦中试产线 Agent',
    preset: 'hydration-distillation-preset v1.3.0',
    skills: '时序趋势分析、设备健康评估',
    points: [
      { desc: '冷冻水总管温度', key: '07TI-05002', unit: '°C', value: '24.10' },
      { desc: '冷冻上水总管压力', key: '07PI-05014', unit: 'kPa', value: '198.04' },
      { desc: '中压蒸汽总管压力', key: '07PI-05034', unit: 'kPa', value: '675.23' },
      { desc: '低压蒸汽总管压力', key: '07PI-05032', unit: 'kPa', value: '409.95' },
    ],
  },
]

export interface MonitorTaskItem {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly agent: string
  readonly preset: string
  readonly trigger: string
  readonly resultStatusKey: ThingsBoardHomeKey
  readonly resultDetail: string
  readonly nextRun: string
  readonly defaultEnabled: boolean
}

export const MONITOR_TASKS: readonly MonitorTaskItem[] = [
  {
    id: 'mon-r01-temp',
    name: '水合反应温度稳定性',
    description: '监测 0701-R-01 水合釜温度与碱腈比波动，判断是否超出工艺允许范围。',
    agent: '0701-R-01 水合反应釜',
    preset: 'hydration-distillation v1.3.0',
    trigger: '定时监测 · 每 10 分钟',
    resultStatusKey: 'statusNormal',
    resultDetail: '温度波动在允许范围内',
    nextRun: '10 分钟后',
    defaultEnabled: true,
  },
  {
    id: 'mon-r03-distill',
    name: '碱解精馏分离性能',
    description: '评估 0701-R-03 精馏塔塔压与塔釜温差，跟踪二钠盐关键组分稳定度。',
    agent: '0701-R-03 碱解反应精馏塔',
    preset: 'hydration-distillation v1.3.0',
    trigger: '数据触发（组分偏离）',
    resultStatusKey: 'statusReached',
    resultDetail: '二钠盐 IDA 含量稳定',
    nextRun: '持续监听',
    defaultEnabled: true,
  },
  {
    id: 'mon-e01-heat',
    name: '缩合换热效率评估',
    description: '监测 0708-E-01 缩合换热器进出口温差与蒸汽流量，识别结垢劣化趋势。',
    agent: '配料缩合',
    preset: 'equipment-diagnosis v1.2.1',
    trigger: '定时监测 · 每 30 分钟',
    resultStatusKey: 'statusAttention',
    resultDetail: '换热能力较基准下降约 8.5%',
    nextRun: '18 分钟后',
    defaultEnabled: true,
  },
  {
    id: 'mon-util-chill',
    name: '公用冷冻水与蒸汽管网监测',
    description: '巡检 07-UTIL-HDR 冷冻水温度与中低压蒸汽总管压力波动。',
    agent: '双甘膦中试产线 Agent',
    preset: 'process-optimization v1.1.0',
    trigger: '定时监测 · 每 15 分钟',
    resultStatusKey: 'statusNormal',
    resultDetail: '各总管压力运行正常',
    nextRun: '12 分钟后',
    defaultEnabled: true,
  },
]

export interface RunRecordItem {
  readonly id: string
  readonly startedAt: string
  readonly agent: string
  readonly target: string
  readonly presetVersion: string
  readonly trigger: string
  readonly statusKey: ThingsBoardHomeKey
  readonly toolCalls: number
  readonly duration: string
  readonly summary: string
  readonly steps: readonly { readonly title: string; readonly detail: string }[]
}

export const RUN_RECORDS: readonly [RunRecordItem, ...RunRecordItem[]] = [
  {
    id: 'R-20261129-0940',
    startedAt: '2026-11-29 09:40',
    agent: '0701-R-01 水合反应釜',
    target: '0701-R-01 水合反应釜',
    presetVersion: 'v1.3.0',
    trigger: '手动会话',
    statusKey: 'statusSuccess',
    toolCalls: 3,
    duration: '28.6 s',
    summary: '0701-R-01 釜温在 09:20–10:10 出现短时波动，结合碱腈比与外冷流量已给出原因分析。',
    steps: [
      { title: '接收用户请求', detail: '分析 0701-R-01 水合反应釜最近 24 小时温度与压力变化' },
      { title: '调用 ThingsBoard Query', detail: '获取 07TIC-01101、07PI-01106、07FIC-01102 历史时序' },
      { title: '调用 Python Analysis', detail: '执行趋势分段与碱腈比相关性分析' },
      { title: '调用 Knowledge Search', detail: '检索《水合精馏 SOP》第 4.2 节与历史案例' },
      { title: '生成分析结论', detail: '输出根因判定与冷却水阀核查建议' },
    ],
  },
  {
    id: 'R-20261129-0920',
    startedAt: '2026-11-29 09:20',
    agent: '双甘膦中试产线 Agent',
    target: '双甘膦中试产线',
    presetVersion: 'v1.3.0',
    trigger: '定时监测',
    statusKey: 'statusSuccess',
    toolCalls: 4,
    duration: '46.2 s',
    summary: '全线 10 工序核心指标巡检完成，水合与脱色平稳，关注缩合换热器温差小幅下降。',
    steps: [
      { title: '触发定时巡检', detail: '读取双甘膦中试产线关键设备快照' },
      { title: '调用 ThingsBoard Query', detail: '批量查询 0701/0702/0708/0709 核心点位' },
      { title: '调用 Python Analysis', detail: '计算各单元与基准工况偏差' },
      { title: '生成巡检摘要', detail: '汇总 1 项需关注项并写入运行记录' },
    ],
  },
  {
    id: 'R-20261129-0850',
    startedAt: '2026-11-29 08:50',
    agent: '配料缩合',
    target: '0708-E-01 缩合换热器',
    presetVersion: 'v1.2.1',
    trigger: '事件触发',
    statusKey: 'statusNeedsReview',
    toolCalls: 3,
    duration: '41.3 s',
    summary: '0708-E-01 换热效率下降约 8.5%，建议人工核对蒸汽冷凝液罐 0708-T-01 排放与结垢情况。',
    steps: [
      { title: '接收告警触发', detail: '0708-E-01 出口温差低于基线阈值' },
      { title: '调用 ThingsBoard Query', detail: '获取 07TI-0807、07TI-0808、07FI-08201、07LI-08201' },
      { title: '调用 Knowledge Search', detail: '匹配换热器结垢与冷凝液排液案例' },
    ],
  },
  {
    id: 'R-20261129-0820',
    startedAt: '2026-11-29 08:20',
    agent: '冷析过滤',
    target: '0703-CR-01 IDA冷析结晶器',
    presetVersion: 'v1.1.0',
    trigger: '定时监测',
    statusKey: 'statusSuccess',
    toolCalls: 2,
    duration: '21.4 s',
    summary: '冷析结晶温度 6.16°C 稳定在目标区间，冷冻水回水温差正常。',
    steps: [
      { title: '调用 ThingsBoard Query', detail: '查询 07TIC-03101、07TI-03102、07TI-03103' },
      { title: '生成结论', detail: '各项参数均在工艺窗口内' },
    ],
  },
]

export interface EventRecordItem {
  readonly id: string
  readonly kind: 'raw' | 'diagnosis'
  readonly target: string
  readonly severity: 'high' | 'medium' | 'low'
  readonly time: string
  readonly statusKey: ThingsBoardHomeKey
  readonly summary: string
  readonly alarmCode: string
  readonly alarmContent: string
  readonly agent: string
  readonly preset: string
  readonly skills: readonly string[]
  readonly tools: readonly string[]
  readonly conclusion: string
}

export const EVENT_RECORDS: readonly [EventRecordItem, ...EventRecordItem[]] = [
  {
    id: 'evt-01',
    kind: 'raw',
    target: '0701-R-01 水合反应釜',
    severity: 'high',
    time: '2026-11-29 09:20',
    statusKey: 'statusProcessing',
    summary: '反应温度持续升高，超出目标上限（43.2 °C > 41.5 °C）',
    alarmCode: 'DCS-0701-TI-HIGH',
    alarmContent: '07TIC-01101 温度超上限：43.2 °C（目标上限 41.5 °C）',
    agent: '0701-R-01 水合反应釜',
    preset: 'hydration-distillation-preset v1.3.0',
    skills: ['时序趋势分析 v1.2.1', '反应温度异常诊断 v1.0.0', '工艺偏差分析 v1.2.0'],
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    conclusion: '0701-R-01 在 09:20 出现温升，结合 0701-E-02A 冷却水回水温度与碱腈比数据，判定为外冷换热负荷波动引起的工艺偏差，建议核查冷却水调节阀开度。',
  },
  {
    id: 'evt-02',
    kind: 'diagnosis',
    target: '0708-E-01 缩合换热器',
    severity: 'medium',
    time: '2026-11-29 08:50',
    statusKey: 'statusAnalyzed',
    summary: '基于进出口温差与蒸汽流量分析，换热效率较基线下降约 8.5%',
    alarmCode: 'EIOT-DIAG-0708-E01',
    alarmContent: '0708-E-01 传热系数连续 6 小时缓慢下降',
    agent: '配料缩合',
    preset: 'charging-condensation v1.2.0',
    skills: ['设备健康评估 v1.1.0', '时序趋势分析 v1.2.1'],
    tools: ['ThingsBoard Query', 'Python Analysis'],
    conclusion: '建议安排核对 0708-T-01 蒸汽冷凝液液位 07LI-08201 及管程结垢情况，必要时在班次切换窗口执行反洗。',
  },
  {
    id: 'evt-03',
    kind: 'raw',
    target: '0701-R-03 碱解反应精馏塔',
    severity: 'low',
    time: '2026-11-29 07:45',
    statusKey: 'statusRecovered',
    summary: '在线分析仪 NH3 通道瞬时出现 -3402823 坏值，已自动隔离并恢复',
    alarmCode: 'TB-AI-BAD-VALUE',
    alarmContent: '二钠盐在线分析仪通道短暂失联，已按坏值规则拦截',
    agent: '0701-R-03 碱解反应精馏塔',
    preset: 'hydration-distillation-preset v1.3.0',
    skills: ['时序趋势分析 v1.2.1'],
    tools: ['ThingsBoard Query'],
    conclusion: '属于在线仪表瞬时通信坏值，未影响精馏塔本体温度与压力运行。',
  },
]

export interface SuggestionItem {
  readonly id: string
  readonly badge: string
  readonly title: string
  readonly summary: string
  readonly sessions: number
  readonly runs: number
  readonly benefit: string
  readonly tools: readonly string[]
  readonly steps: readonly string[]
  readonly feedback: readonly string[]
  readonly impact: readonly string[]
}

export const SUGGESTION_ITEMS: readonly [SuggestionItem, ...SuggestionItem[]] = [
  {
    id: 'sug-1',
    badge: '创建 Skill',
    title: '创建「外冷器换热效率诊断」Skill',
    summary: '多次对话与运行中高频涉及 0701-E-02A 与 0708-E-01 换热效率排查，已积累稳定分析步骤，可沉淀为复用 Skill。',
    sessions: 12,
    runs: 36,
    benefit: '提升相关分析复用率约 70%，减少重复排查步骤',
    tools: ['ThingsBoard Query：读取换热器进出口温度与蒸汽/冷却水流量', 'Python Analysis：计算传热温差并与历史基线对比'],
    steps: ['拉取换热器进出口温度与循环流量', '计算当前传热效率并与历史干净基线对比', '排查冷凝液积液与阀门开度', '输出清洗或调阀建议'],
    feedback: ['“该方法能快速区分结垢与冷却水波动，建议固定成标准 Skill。”'],
    impact: ['适用对象：水合冷却器、酸化换热器、缩合换热器', '潜在受益：水合精馏、脱色酸化、配料缩合 3 个工序 Agent'],
  },
  {
    id: 'sug-2',
    badge: '更新 Skill',
    title: '为「时序趋势分析」补充在线分析仪坏值清洗规则',
    summary: '近期 4 次运行中出现 -3402823 等仪表坏值，建议在 Skill 中显式声明自动剔除与告警分流规则。',
    sessions: 6,
    runs: 18,
    benefit: '消除仪表通信抖动导致的误报，提升诊断准确率',
    tools: ['ThingsBoard Query：查询在线分析仪及质量码', 'Python Analysis：按物理上下限与哨兵值过滤异常点'],
    steps: ['检查数值是否落入物理合理区间', '隔离 -3402823 等哨兵值并标记仪表健康提醒', '仅使用有效点参与趋势拟合'],
    feedback: ['“自动区分仪表坏值和真实工艺异常非常实用。”'],
    impact: ['适用对象：全部挂载在线分析仪的工序与设备 Agent'],
  },
  {
    id: 'sug-3',
    badge: '分配到 Preset',
    title: '将「反应温度异常诊断」分配给 charging-condensation Preset',
    summary: '该 Skill 在水合精馏评估得分 4.7/5，可直接复用到配料缩合 0708-R-01 管式反应器温控分析。',
    sessions: 5,
    runs: 14,
    benefit: '缩短缩合反应温升排查时间',
    tools: ['ThingsBoard Query', 'Python Analysis', 'Knowledge Search'],
    steps: ['在 Preset 新版本中绑定 Skill', '使用历史缩合异常记录跑回归验证', '发布新版本并分配给配料缩合 Agent'],
    feedback: ['“缩合段同样依赖进料配比与换热联动分析。”'],
    impact: ['适用对象：配料缩合工序及 0708-R-01 设备 Agent'],
  },
]
