export const NS = 'thingsboard.home'
export const zh = {
  panel: '数据总览', title: '数据总览', subtitle: '设备、告警、仪表板与平台活动',
  refresh: '刷新数据', overviewError: '总览数据加载失败，请重试', sectionError: '此部分数据暂时无法读取',
  deviceOverview: '实体概览', operationOverview: '运营概览', device: '设备', alarm: '告警',
  assets: '资产', users: '用户', customers: '客户', dashboards: '仪表板',
  recentDashboards: '最近仪表板', recentDashboardsHint: '最近创建和更新的仪表板', viewAll: '查看全部',
  noDashboards: '暂无仪表板', unknownDate: '时间未知', quickLinks: '快速链接', quickLinksHint: '常用 ThingsBoard 管理页面',
  entities: '实体', api: 'API 调用', usageCategory: '使用情况类型', messages: '传输消息',
  jsExecutions: 'JavaScript 执行', emails: '邮件', sms: '短信', activity: '活动趋势',
  periodTotal: '本时段', last30Days: '最近 30 天', stale: '当前显示上次成功读取的数据',
  activeDevicesCountHourly: '活跃设备', transportMsgCountHourly: '传输消息', storageDataPointsCountHourly: '存储数据点',
  loading: '正在读取数据…', empty: '当前时段暂无数据', retry: '刷新重试', error: '数据暂时无法读取', updated: '最近更新', legacy: '打开旧版控制台',
  accountMenu: '用户菜单', accountLoading: '正在读取用户…', accountUnavailable: '用户信息不可用',
  signOut: '退出登录', signingOut: '正在退出…', signOutFailed: '退出失败，请重试',
} as const
export const en: Record<keyof typeof zh, string> = {
  panel: 'Data overview', title: 'Data overview', subtitle: 'Devices, alarms, dashboards, and platform activity',
  refresh: 'Refresh data', overviewError: 'Overview data could not load. Try again', sectionError: 'This data is temporarily unavailable',
  deviceOverview: 'Entity overview', operationOverview: 'Operations overview', device: 'Devices', alarm: 'Alarms',
  assets: 'Assets', users: 'Users', customers: 'Customers', dashboards: 'Dashboards',
  recentDashboards: 'Recent dashboards', recentDashboardsHint: 'Recently created and updated dashboards', viewAll: 'View all',
  noDashboards: 'No dashboards yet', unknownDate: 'Date unavailable', quickLinks: 'Quick links', quickLinksHint: 'Common ThingsBoard management pages',
  entities: 'Entities', api: 'API calls', usageCategory: 'Usage category', messages: 'Transport messages',
  jsExecutions: 'JavaScript executions', emails: 'Emails', sms: 'SMS', activity: 'Activity',
  periodTotal: 'This period', last30Days: 'Last 30 days', stale: 'Showing the last successfully loaded data',
  activeDevicesCountHourly: 'Active devices', transportMsgCountHourly: 'Transport messages', storageDataPointsCountHourly: 'Stored data points',
  loading: 'Loading data…', empty: 'No data in this period', retry: 'Refresh and retry', error: 'Data is temporarily unavailable', updated: 'Last updated', legacy: 'Open legacy console',
  accountMenu: 'User menu', accountLoading: 'Loading user…', accountUnavailable: 'User unavailable',
  signOut: 'Sign out', signingOut: 'Signing out…', signOutFailed: 'Could not sign out. Try again',
}
export type ThingsBoardHomeKey = keyof typeof zh
