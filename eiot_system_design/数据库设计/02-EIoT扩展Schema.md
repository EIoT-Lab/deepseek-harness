# 基于 ThingsBoard 的 EIoT 数据库设计

**评审修订版 · 2026-11-29。** 首期假设一套 ThingsBoard CE、一个入口后端和每用户一个 DSH Host。在现有 PostgreSQL 16 实例（`10.88.0.2:5432`）上**单独新建独立的 `eiot` 数据库**（与 `thingsboard`、`chemical_iot` 并列，库内使用 `eiot` schema），实现与 ThingsBoard 升级、迁移和备份的彻底解耦。现场基线见[第一部分 · ThingsBoard 现场 Schema](01-ThingsBoard现场Schema.md)，双甘膦五层实体清单见[双甘膦产线分层关系](04-双甘膦产线分层关系.md)，页面范围见 [V4 设计总览](../design/eiot-os-v4/00-eiot-os-v4-all-pages-contact-sheet.jpg)。

## 1. 数据归属

| 数据 | 存储与责任方 |
|---|---|
| 用户、租户、客户、工厂资产树（工厂/产线/工序/设备）、传感器测点（Device）、属性、遥测、工业告警 | `thingsboard` 库，由 ThingsBoard 管理，通过其 REST API 按当前用户授权读取。EIoT 仅保存引用的实体类型与 UUID |
| 个人 Host 绑定、入口会话、Agent 职责与目标、已发布 Preset 版本、业务运行摘要、诊断结论 | 独立 **`eiot` 数据库**（`eiot` schema），由 EIoT 后端管理。供同事查看的共享摘要需经权限检查并显式发布 |
| 私人对话、完整 Trajectory、个人模型凭据、插件与草稿 | 个人 DSH Host 本地管理。`eiot` 仅保存定位某次运行的 `host_id`、`dsh_session_id` 和轮次引用 |
| 工艺分析历史数据与知识内容 | 已有独立 `chemical_iot` 库保存原始数据。后续接入时用来源标识与外部 ID 引用，并校验数据源访问范围 |

独立 `eiot` 数据库配置独立的迁移角色（`eiot_migrator`，负责 DDL）与运行角色（`eiot_app`，仅授予 `eiot` schema 内所需表的 DML 权限），运行角色对 `thingsboard` 库无任何直接数据库权限。ThingsBoard 密码和模型密钥仍由原有凭据服务保管。宿主机个人目录 `~/.dsh-hosts/<tb_user_id>` 与 `DSH_INSTANCE_ID` 统一使用经验证的 ThingsBoard 用户 UUID（`tb_user_id`），与已有个人目录兼容；`eiot` 库内各表的外键关联统一使用 `user_hosts.id`（`host_id`），两者职责分离、避免混用。[个人 Host 配置](../../packages/integration/thingsboard/README.zh.md)

## 2. 从五层资产模型推导 Agent

双甘膦产线在 ThingsBoard 中按五层建立（见[双甘膦产线分层关系](04-双甘膦产线分层关系.md)）：`工厂 → 产线 → 工序 → 设备` 均为 `Asset`（各自拥有独立 UUID），最末级 `Device` 为单个传感器/测点，一个设备 `Asset` 通过 `Contains` 包含多个传感器 `Device`。

| ThingsBoard 的现场结构 | EIoT 设计决定 |
|---|---|
| `asset.id`、租户内名称唯一、`customer_id` | `agents` 有独立 UUID，并在 `(tenant_id, plant_asset_id, name)` 内唯一（支持同租户多厂区同名 Agent）。记录所属工厂 Asset UUID 及可选的 Customer 范围；客户归属变化需重新鉴权 |
| `asset.asset_profile_id → asset_profile.id` | `agents.preset_version_id → preset_versions.id`。同一版本可供多个 Agent 使用，发布新版本后显式分配到实例 |
| `relation`（`Contains` 树 + `Feeds` 流向） | `agent_targets` 绑定 Agent 的职责根目标——产线/工序/设备级 Agent 绑定对应 `ASSET` UUID（运行期按 ThingsBoard `Contains` 自动遍历下属设备与传感器）；`agent_runs` 的单次目标既可指向 `ASSET`（如整台反应釜 `0701-R-01`），也可指向触发异常的具体传感器 `DEVICE`（如 `07TIC-01101`） |
| `asset.version` 与 `asset_profile.version` | EIoT 用 `agents.revision` 做乐观锁并发编辑，用不可变的 `preset_versions.id` 与 `definition_sha256` 锁定发布快照；每次运行固化其实际采用的版本 |
| ThingsBoard 的空 UUID 哨兵值（`13814000-1dd2-11b2-8080-808080808080`） | 现场实测 ThingsBoard 对“无 Customer”或 `SYS_ADMIN` 的 `tenant_id` 写入该哨兵 UUID 而非 SQL `NULL`。接口层必须在写入与鉴权前将其归一化为 SQL `NULL`，库内用 `CHECK` 约束禁止该哨兵 UUID 入库；`SYS_ADMIN` 不归属业务租户，不直接建业务 Host |
| 工业告警有来源实体、确认及清除状态 | Agent 诊断作为独立业务记录，可关联已有告警。诊断的处理状态与工业告警的确认、恢复状态分别维护 |

**共享粒度。** 工厂 Agent 属于租户及指定工厂。用户打开它时，应同时满足工厂可见、目标对象可读、EIoT 操作获准三个条件。用户能看已发布的工厂运行摘要时，私人 Trajectory 的访问仍受 Host 归属限制。详情页的「继续 Chat」允许有权的同事基于已发布摘要（`summary`）在自己的 Host 发起新对话。[Agent 设置](../design/eiot-os-v4/09-agent-detail-settings-v4.png) · [Preset 详情](../design/eiot-os-v4/19-agent-preset-detail-v4.png)

## 3. 一期物理设计

在独立数据库 `eiot` 中创建 `eiot` schema，一期包含六张表，覆盖“登录个人 Host → 从工厂对象找到 Agent → 使用指定 Preset 分析 → 在运行列表查看摘要并返回个人会话”。UUID 由服务端生成，时间采用 `timestamptz`；从 ThingsBoard 接收的毫秒时间在接口层转换。

```sql
-- 1) 由 DBA 或初始化脚本在 PostgreSQL 实例上创建独立数据库与角色（一次性）：
-- CREATE DATABASE eiot WITH ENCODING 'UTF8';
-- \connect eiot
-- REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE SCHEMA eiot;

-- ThingsBoard 用来表示“空关联”的固定哨兵 UUID：13814000-1dd2-11b2-8080-808080808080
-- 以下所有业务外部 UUID 列均通过 CHECK 拒绝该哨兵值，接口层须提前归一化为 NULL 或拒绝。

CREATE TABLE eiot.user_hosts (
    id uuid PRIMARY KEY,  -- 个人 Host 的内部稳定 UUID（供库内各表外键引用）。
    tenant_id uuid NOT NULL CHECK (tenant_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 用户所属业务租户 UUID，对应 thingsboard.tenant.id；拒绝 SYS_ADMIN 空租户。
    tb_user_id uuid NOT NULL UNIQUE CHECK (tb_user_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 拥有此 Host 的 ThingsBoard 用户 UUID，同时作为 DSH_INSTANCE_ID 与 ~/.dsh-hosts/<tb_user_id> 目录名。
    created_at timestamptz NOT NULL DEFAULT now(),  -- 首次登记用户与 Host 绑定的时刻。
    UNIQUE (tenant_id, id)
);

CREATE TABLE eiot.gateway_sessions (
    id uuid NOT NULL UNIQUE,  -- 非敏感会话 ID，供日志、活跃代理 Socket 追踪与排障使用（不暴露 token_hash）。
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),  -- 浏览器入口会话令牌的 SHA-256 摘要（32 字节）。
    tenant_id uuid NOT NULL,  -- 入口会话所属的租户 UUID，与 host_id 共同引用该租户的个人 Host。
    host_id uuid NOT NULL,  -- 本次登录获准访问的个人 Host UUID，对应 eiot.user_hosts.id。
    issued_at timestamptz NOT NULL DEFAULT now(),  -- 签发入口会话的时刻。
    expires_at timestamptz NOT NULL,  -- 入口会话自然到期的时刻。
    revoked_at timestamptz,  -- 主动撤销时刻（如退出、切号）；NULL 表示未撤销，仍须检查 expires_at。
    CHECK (expires_at > issued_at),
    CHECK (revoked_at IS NULL OR revoked_at >= issued_at),
    FOREIGN KEY (tenant_id, host_id) REFERENCES eiot.user_hosts (tenant_id, id)
);
CREATE INDEX gateway_sessions_active ON eiot.gateway_sessions (tenant_id, host_id) WHERE revoked_at IS NULL;
CREATE INDEX gateway_sessions_expiry ON eiot.gateway_sessions (expires_at);

CREATE TABLE eiot.preset_versions (
    id uuid PRIMARY KEY,  -- 已发布 Preset 快照的不可变 UUID；Agent 与运行记录引用它锁定版本。
    tenant_id uuid NOT NULL CHECK (tenant_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 拥有此版本的 ThingsBoard 租户 UUID。
    preset_key text NOT NULL,  -- 租户内标识同一套 Preset 的稳定业务键；多个版本共用它。
    display_name text NOT NULL,  -- 前端展示名称，例如“水合精馏诊断预设”。
    version_label text NOT NULL,  -- 版本标记，例如 v1.2；在同一租户的同一 preset_key 内唯一。
    runtime_preset_id text NOT NULL,  -- 个人 Host 在 DSH 中选择该 Preset 时使用的原生标识。
    definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),  -- 发布时冻结的 Preset 定义（JSON 对象）。
    definition_sha256 bytea NOT NULL CHECK (octet_length(definition_sha256) = 32),  -- 规范化 definition 的 SHA-256 摘要，供 Host 执行前快速核对本地配置是否漂移。
    published_by uuid NOT NULL CHECK (published_by <> '13814000-1dd2-11b2-8080-808080808080'),  -- 发布者的 ThingsBoard 用户 UUID。
    published_at timestamptz NOT NULL DEFAULT now(),  -- 正式发布的时刻。
    UNIQUE (tenant_id, preset_key, version_label),
    UNIQUE (tenant_id, id)
);

CREATE TABLE eiot.agents (
    id uuid PRIMARY KEY,  -- 工厂 Agent 实例 UUID。
    tenant_id uuid NOT NULL CHECK (tenant_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 所属 ThingsBoard 租户 UUID。
    plant_asset_id uuid NOT NULL CHECK (plant_asset_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 所属工厂的 ThingsBoard Asset UUID（例如「和邦化工」）。
    customer_id uuid CHECK (customer_id IS NULL OR customer_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 可选客户 UUID；ThingsBoard 空 UUID 须在写入前转为 NULL。
    name text NOT NULL,  -- 页面显示的 Agent 名称；在同一租户的同一工厂内唯一。
    scope_kind text NOT NULL CHECK (scope_kind IN ('line', 'process', 'equipment')),  -- 职责层级：line 产线、process 工序、equipment 设备。
    responsibility text NOT NULL,  -- 业务职责描述，例如“分析水合反应釜温度与碱腈比异常”。
    preset_version_id uuid NOT NULL,  -- 当前分配的发布版本 UUID；新建运行时复制到 agent_runs。
    enabled boolean NOT NULL DEFAULT true,  -- 是否接受新运行请求；停用保留历史记录。
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),  -- 并发编辑乐观锁版本号，更新成功加一。
    created_by uuid NOT NULL CHECK (created_by <> '13814000-1dd2-11b2-8080-808080808080'),  -- 创建者的 ThingsBoard 用户 UUID。
    updated_by uuid NOT NULL CHECK (updated_by <> '13814000-1dd2-11b2-8080-808080808080'),  -- 最近一次修改者的 ThingsBoard 用户 UUID。
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (updated_at >= created_at),
    UNIQUE (tenant_id, plant_asset_id, name),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, preset_version_id) REFERENCES eiot.preset_versions (tenant_id, id)
);
CREATE INDEX agents_plant ON eiot.agents (tenant_id, plant_asset_id, scope_kind);

CREATE TABLE eiot.agent_targets (
    tenant_id uuid NOT NULL,  -- 所属 ThingsBoard 租户 UUID。
    agent_id uuid NOT NULL,  -- 负责该目标的 Agent UUID。
    tb_entity_type text NOT NULL CHECK (tb_entity_type IN ('ASSET', 'DEVICE')),  -- 目标实体类型；产线/工序/设备绑定为 ASSET，特殊单点监控可绑定 DEVICE。
    tb_entity_id uuid NOT NULL CHECK (tb_entity_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 目标在 ThingsBoard 中的 UUID。
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, agent_id, tb_entity_type, tb_entity_id),
    FOREIGN KEY (tenant_id, agent_id) REFERENCES eiot.agents (tenant_id, id)
);
CREATE INDEX targets_by_object ON eiot.agent_targets (tenant_id, tb_entity_type, tb_entity_id);

CREATE TABLE eiot.agent_runs (
    id uuid PRIMARY KEY,  -- 一次分析运行的 UUID。
    tenant_id uuid NOT NULL,  -- 所属租户 UUID；复合外键保证 Host、Agent、Preset 版本同租户。
    host_id uuid NOT NULL,  -- 执行此次运行的个人 Host UUID，对应 eiot.user_hosts.id。
    agent_id uuid NOT NULL,  -- 所属业务 Agent UUID。
    preset_version_id uuid NOT NULL,  -- 本次运行实际采用的不可变 Preset 版本 UUID。
    target_type text NOT NULL CHECK (target_type IN ('ASSET', 'DEVICE')),  -- 本次分析目标类型（整台设备/工序/产线为 ASSET，单传感器异常为 DEVICE）。
    target_id uuid NOT NULL CHECK (target_id <> '13814000-1dd2-11b2-8080-808080808080'),  -- 本次分析目标的 ThingsBoard UUID；解绑后仍保留。
    trigger_kind text NOT NULL CHECK (trigger_kind IN ('manual', 'alarm', 'scheduled', 'continue_chat')),  -- 触发来源：人工发起、告警触发、定时巡检、基于共享摘要继续对话。
    request_key uuid NOT NULL,  -- 发起方提供的幂等键，同一 Host 重试时复用以避免重复建 Run。
    status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),  -- 运行状态。
    failure_code text,  -- 程序可识别的失败原因代码，仅在 status = 'failed' 时允许填写。
    summary text,  -- 业务运行摘要（如结论概要），供运行列表展示与「继续 Chat」引用。
    summary_published_at timestamptz,  -- 显式发布摘要供同厂有权同事可见的时刻；NULL 表示仅执行者本人可见。
    dsh_session_id text,  -- 执行 Host 返回的 DSH 私人会话 ID。
    dsh_turn_ref text,  -- 该会话内对应本次运行的轮次引用；填写时必须同时有 dsh_session_id。
    created_at timestamptz NOT NULL DEFAULT now(),  -- 后端创建运行记录的时刻。
    started_at timestamptz,  -- Host 实际开始执行的时刻；进入 running 或 succeeded 时必填。
    finished_at timestamptz,  -- 运行进入终态（succeeded / failed / cancelled）的时刻。
    CHECK (status = 'failed' OR failure_code IS NULL),
    CHECK (summary_published_at IS NULL OR summary IS NOT NULL),
    CHECK (dsh_turn_ref IS NULL OR dsh_session_id IS NOT NULL),
    CHECK (started_at IS NULL OR started_at >= created_at),
    CHECK (NOT (status IN ('running', 'succeeded')) OR started_at IS NOT NULL),
    CHECK ((status IN ('succeeded', 'failed', 'cancelled')) = (finished_at IS NOT NULL)),
    CHECK (finished_at IS NULL OR finished_at >= COALESCE(started_at, created_at)),
    UNIQUE (tenant_id, host_id, request_key),
    FOREIGN KEY (tenant_id, host_id) REFERENCES eiot.user_hosts (tenant_id, id),
    FOREIGN KEY (tenant_id, agent_id) REFERENCES eiot.agents (tenant_id, id),
    FOREIGN KEY (tenant_id, preset_version_id) REFERENCES eiot.preset_versions (tenant_id, id)
);
CREATE INDEX runs_by_agent ON eiot.agent_runs (tenant_id, agent_id, created_at DESC);
CREATE INDEX runs_by_host ON eiot.agent_runs (tenant_id, host_id, created_at DESC);
```

**约束的执行位置。** 库内复合外键防止跨租户写入，空 UUID `CHECK` 防止 ThingsBoard 哨兵值污染业务数据。外部实体 UUID 归属 ThingsBoard，绑定前由后端通过 ThingsBoard API 检查类型、租户、工厂层级关系及操作者权限，读取时重新鉴权。目标被删除或权限被收回时，保留历史运行并停止新的调用。Agent 配置以预期 `revision` 做条件更新并刷新 `updated_by` / `updated_at`；撤下实例使用 `enabled`。已发布 `preset_versions` 只允许新增和读取，表结构变更仅归迁移角色持有。

**登录与重启。** 网关只保存随机会话令牌的 SHA-256 摘要，日志和活跃代理 Socket 追踪使用 `gateway_sessions.id`，按已验证的 `tb_user_id` 查找个人 Host。进程管理器按 Host ID 合并重复启动请求，重启后核对进程身份及就绪状态再恢复路由；PID、端口仅作为运行时状态。切换账号或退出时撤销当前入口会话、销毁名下代理连接并通知对应 Host 退出，但保留个人工作目录 `~/.dsh-hosts/<tb_user_id>`。

**执行与追溯。** 服务端从已认证的 Host 和已授权的 Agent 创建 Run；事务内确认目标绑定，固化本次目标与 `preset_version_id`，以 `request_key` 去重。Host 执行前比对 `definition_sha256` 确认本地 Preset 一致，缺少依赖时记录 `failure_code`。数据库提交与触发 DSH 属于两步，重试须按 Run ID 向 Host 核对已执行状态。Session 与轮次引用由 Host 回填；`dsh_turn_ref` 的具体编码待对接原生 Trajectory 跳转时确定。并发替换 Preset 或解除目标绑定后，已有 Run 仍引用原值。

## 4. 后续页面如何扩展

| V4 页面 | 拟增数据及关键约束 |
|---|---|
| 数字工厂、ThingsBoard 数据源 | 3D 模型只有一个稳定节点键时直接存为设备 Asset 的 `SERVER_SCOPE` 属性；有多个模型版本时在 `eiot` 库增加场景绑定表，按 `(tenant_id, model_version, node_key)` 唯一。跨 `chemical_iot` 数据源时显式保存 ThingsBoard UUID 与文本设备 ID 映射并校验单位 |
| 能力中心与 Preset | 为 Skill、Tool 增加能力及不可变版本表，并建立 `preset_versions` 到能力版本的依赖表。Skill 保存方法与内容引用；Tool 保存调用标识、输入输出 schema 和权限要求。知识库关联附带数据源、语料库及文档版本。模型凭据在执行时按引用解析 |
| 草稿、评估与发布 | 私人草稿保存在 DSH。评估批次绑定冻结的候选内容及版本摘要，案例结果逐条保存证据、评分和评审人。确认发布时检查候选内容仍匹配，用事务登记版本和依赖。[评估与发布设计](../design/eiot-os-v4/13-skill-evaluation-publish-chat-v4.png) |
| 监控与运行 | 监控任务记录 Agent、触发条件、计划和授权的后台执行身份，按任务和触发批次唯一避免重复调度。启用无人值守运行前，扩展 `agent_runs` 的执行者模型以支持专用服务身份；个人 Host 继续承担交互运行 |
| 事件与建议 | 诊断关联目标实体、Run 和来源告警，按 `(tenant_id, source_system, source_event_id)` 去重。共享结论与私人轨迹引用分别授权。建议保存证据、审核人、处理状态及转为 Skill 草稿的引用。[事件详情设计](../design/eiot-os-v4/24-operations-events-v4.png) |

## 5. 实施前核对与验收

1. 在独立 `eiot` 数据库上先以迁移角色执行 DDL 验证全部约束与索引，确认 `eiot_app` 运行角色仅拥有 `eiot` schema 最小 DML 权限且配置常规备份。
2. 核实双甘膦产线试点设备（如 `0701-R-01`、`0702-R-02`）在 ThingsBoard 中的 `Asset` UUID、下属传感器 `Device` UUID 及单位，未映射的 3D 节点显示未绑定。
3. A、B 通过同一入口打开同一个已授权 Agent：两人分别取得个人 Host、Session 和 Run；仅发布后的 `summary` 对同厂有权同事可见，B 无法凭 A 的运行链接打开 A 的私人轨迹。
4. 同一登录请求并发到达只启动一个 Host，同一分析请求重试只生成一个 Run。两用户退出后重新登录，各自找回原会话。
5. 将 Agent 从 Preset v1 升到 v2 后，新 Run 记录 v2，旧 Run 仍指向 v1。跨租户绑定与 ThingsBoard 空 UUID 哨兵值由数据库直接拒绝，同租户无目标权限的请求由后端拒绝。
