# ThingsBoard 现场数据库 Schema

2026-11-29 只读核对。本文记录 EIoT 将要连接的现场结构，供建模和评审使用。[第二部分 · EIoT 扩展 Schema](02-EIoT扩展Schema.md)

## 基线与范围

| 项目 | 现场结果 |
|---|---|
| PostgreSQL | 16.13 |
| ThingsBoard 数据库与命名空间 | `thingsboard.public` |
| 平台标记 | `tb_schema_settings.product = CE`，`schema_version = 4003001002`。应用程序的发行版本需另从部署清单确认 |
| 对象数 | 53 张普通表、11 张分区父表、76 张分区子表、6 个视图 |
| 插件与遥测存储 | `thingsboard` 安装了 `plpgsql`；历史遥测表使用 PostgreSQL 声明式范围分区 |
| EIoT 命名空间 | 核对时 `thingsboard` 库尚无 `eiot` schema |

表、列、键、索引和分区来自只读事务中的 PostgreSQL 系统目录；产品与版本标记来自平台 schema 元数据。文末字典覆盖全部 64 张业务基表和 6 个视图的列，分区子表按父表归并。六个视图的计算方式已对照现场 PostgreSQL 视图定义。默认值、触发器和数据库授权需在编写迁移时单独核对。本文不包含用户行、设备读数或凭据值。

## 从工厂设备追到一条遥测

| 查找步骤 | 实表与字段 | 使用时要注意 |
|---|---|---|
| 确定操作者 | `tb_user.id / tenant_id / customer_id / authority`，`tenant.id`，`customer.id` | 使用 ThingsBoard 验证后的用户身份。`tb_user.email` 有唯一约束；引用用户使用稳定的 UUID |
| 确定对象和模型 | `asset.asset_profile_id → asset_profile.id`，`device.device_profile_id → device_profile.id` | 两条均为现场物理外键。四张表各自有租户内名称唯一约束。资产和设备有独立的 UUID |
| 从工厂找到设备 | `relation` 的起点与终点均由类型和 UUID 表示，另有关系组、关系名 | 沿现场约定的方向和关系名遍历。关系表没有 `tenant_id` 列；两端对象的租户和可见范围须分别校验 |
| 读取属性 | `attribute_kv(entity_id, attribute_type, attribute_key)`，`key_dictionary(key, key_id)` | 属性按作用域和键区分。名称通过字典解析为整数键；值依类型落在 `bool_v / str_v / long_v / dbl_v / json_v` |
| 读取趋势与最新点 | `ts_kv(entity_id, key, ts)`，`ts_kv_latest(entity_id, key)` | 括号内为各表主键。曲线按实体、整数键、毫秒时间范围读取；设备卡片可取最新值。历史表按 `ts` 范围分区 |
| 追溯告警 | `alarm.id / originator_type / originator_id / severity / acknowledged / cleared`；`entity_alarm(entity_id, alarm_id)` | 原始告警与受影响实体是两个概念。`entity_alarm.alarm_id` 外键指向告警并随其删除；来源类型在 `alarm` 中是整数，在 `relation` 中是文本 |

设计稿中的 R-01 是业务示例。本次核对确认了查找路径；现场 R-01 的 Asset/Device UUID、采集设备、实际温度键、单位以及工序关系，须由有权查看该工厂的账号通过 ThingsBoard 核对。不能仅凭名称把示意图中的设备与采集点绑定。

## Asset 对 EIoT Agent 建模的启示

- **身份与归属。** `asset.id` 标识实例，`tenant_id` 确定租户，`customer_id` 记录客户归属，`(tenant_id, name)` 唯一。EIoT 可以沿用这种租户内实例管理。
- **实例与模板。** `asset_profile` 有名称、描述、默认规则链、队列和仪表板等字段。EIoT 将运行配置集中在可发布的 Preset 版本中，Agent 保存版本引用；旧运行仍可还原当时的配置。
- **关系与约束。** `asset.asset_profile_id` 有外键；`asset.tenant_id`、`asset.customer_id` 在本次约束清单中没有相应外键。设计 EIoT 表时，应明确哪些关联由数据库约束，哪些引用由应用通过 ThingsBoard 检查。现场 `asset.version` 不能当作 Preset 的发布版本号。

## 同一实例上的 chemical_iot

`chemical_iot` 是独立数据库，安装了 TimescaleDB 2.26.1 和 vector 0.8.2。这里已有 `devices(device_id text)`、`sensor_data(time, device_id, tag, value, unit, quality)`、`alarms`、`kb_documents(doc_id text)`、`kb_retrieval_units` 等表。它和 ThingsBoard 都有设备或告警数据，但设备标识类型不同。跨来源对应关系需要显式映射；知识文档引用也应带上来源。第一期可以只使用 ThingsBoard，待核准工艺库的设备映射和授权后再接入。

本设计引用的工艺库字段含义如下。

| 字段 | 含义 |
|---|---|
| `devices.device_id` | 工艺库内标识设备的文本编号，跨库定位同一设备时需要映射到 ThingsBoard UUID。 |
| `sensor_data.time` | 这条测量记录的采样时刻，类型为带时区时间戳。 |
| `sensor_data.device_id` | 本次读数对应的工艺设备编号。 |
| `sensor_data.tag` | 采集点或测量项的名称，用来区分同一设备的多条指标序列。 |
| `sensor_data.value` | 测量得到的数值，按本行的单位解释。 |
| `sensor_data.unit` | 读数使用的计量单位。此列可空，缺失时需核对采集点配置。 |
| `sensor_data.quality` | 采集系统写入的读数质量码；各整数码的含义需核对现场采集协议。 |
| `kb_documents.doc_id` | 在工艺知识库内定位文档的文本标识。 |

## 现场数据字典

展开表名可查看每列的用途、PostgreSQL 类型及是否允许 SQL NULL。字段说明中“对应”表示业务上如何定位对象；数据库实际强制的主键、唯一键和外键列在各表下方。视图列的可空性沿用系统目录。分区父表列出分区键；相同结构的子表不重复展开。

列类型、可空性和约束取自现场快照，视图派生列按现场定义解释。文中引用的应用枚举以上游 v4.3.1.2 为参考，部署的程序版本仍以现场清单为准。[属性作用域枚举](https://github.com/thingsboard/thingsboard/blob/v4.3.1.2/common/data/src/main/java/org/thingsboard/server/common/data/AttributeScope.java) · [上游视图定义](https://github.com/thingsboard/thingsboard/blob/v4.3.1.2/dao/src/main/resources/sql/schema-views.sql) · [通知状态枚举](https://github.com/thingsboard/thingsboard/blob/v4.3.1.2/common/data/src/main/java/org/thingsboard/server/common/data/notification/NotificationStatus.java)

<details><summary><code>admin_settings</code> · 管理设置项 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 管理设置项的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `created_time` | `bigint` | 否 | 管理设置项的创建时间，Unix 毫秒。 |
| `json_value` | `character varying` | 是 | 管理设置的序列化 JSON 内容，与本行的 key 一起解析。 |
| `key` | `character varying(255)` | 是 | 管理设置的查找名称，决定 json_value 对应哪组配置。 |

- `PRIMARY KEY (id)`

</details>

<details><summary><code>ai_model</code> · AI 模型配置 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | AI 模型配置的 UUID。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `created_time` | `bigint` | 否 | AI 模型配置的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `version` | `bigint` | 否 | AI 模型配置的持久化修订号，用于区分更新前后的记录。 |
| `name` | `character varying(255)` | 否 | AI 模型配置的名称。 |
| `configuration` | `jsonb` | 否 | 调用该 AI 模型所需的提供商、模型及连接参数。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, name)`
- 索引 `CREATE INDEX idx_ai_model_tenant_id ON public.ai_model USING btree (tenant_id)`

</details>

<details><summary><code>alarm</code> · 告警 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 告警的 UUID。 |
| `created_time` | `bigint` | 否 | 告警的创建时间，Unix 毫秒。 |
| `ack_ts` | `bigint` | 是 | 告警被确认的时间，Unix 毫秒。 |
| `clear_ts` | `bigint` | 是 | 告警被清除的时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 创建或更新告警时写入的详情，例如告警规则保存的触发值。 |
| `end_ts` | `bigint` | 是 | 此次告警的结束时间，随同一告警的再次触发而更新，Unix 毫秒。实际清除时刻见 clear_ts。 |
| `originator_id` | `uuid` | 是 | 直接产生告警的实体 UUID，配合 originator_type 定位来源。 |
| `originator_type` | `integer` | 是 | 告警来源实体的整数类型代码，现场告警视图以 4 表示资产、5 表示设备。 |
| `propagate` | `boolean` | 是 | 是否沿实体关系向关联对象传播告警。 |
| `severity` | `character varying(255)` | 是 | 告警严重程度，如 CRITICAL、MAJOR 或 WARNING。 |
| `start_ts` | `bigint` | 是 | 此次告警开始发生的时间，Unix 毫秒。 |
| `assign_ts` | `bigint` | 是 | 告警被分配给处理人的时间，Unix 毫秒。 |
| `assignee_id` | `uuid` | 是 | 当前获分配处理该告警的用户 UUID，对应 tb_user.id。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `propagate_relation_types` | `character varying` | 是 | 允许传播告警的关系类型名称列表；上游以逗号分隔多个名称。 |
| `type` | `character varying(255)` | 是 | 告警的业务类型名称，例如“反应釜超温”，用于按同类告警检索。 |
| `propagate_to_owner` | `boolean` | 是 | 是否将告警传播给来源实体的所有者。 |
| `propagate_to_tenant` | `boolean` | 是 | 是否将告警传播给所属租户。 |
| `acknowledged` | `boolean` | 是 | 是否已确认收到告警，用于跟踪人工处理进度。 |
| `cleared` | `boolean` | 是 | 告警是否已清除，用于区分活动告警和已恢复告警。 |

- `PRIMARY KEY (id)`
- 索引 `CREATE INDEX idx_alarm_originator_alarm_type ON public.alarm USING btree (originator_id, type, start_ts DESC)`
- 索引 `CREATE INDEX idx_alarm_originator_alarm_type_active ON public.alarm USING btree (originator_id, type) WHERE (cleared = false)`
- 索引 `CREATE INDEX idx_alarm_originator_created_time ON public.alarm USING btree (originator_id, created_time DESC)`
- 索引 `CREATE INDEX idx_alarm_tenant_alarm_type_active ON public.alarm USING btree (tenant_id, type) WHERE (cleared = false)`
- 索引 `CREATE INDEX idx_alarm_tenant_alarm_type_created_time ON public.alarm USING btree (tenant_id, type, created_time DESC)`
- 索引 `CREATE INDEX idx_alarm_tenant_assignee_created_time ON public.alarm USING btree (tenant_id, assignee_id, created_time DESC)`
- 索引 `CREATE INDEX idx_alarm_tenant_created_time ON public.alarm USING btree (tenant_id, created_time DESC)`

</details>

<details><summary><code>alarm_comment</code> · 告警评论 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 告警评论的 UUID。 |
| `created_time` | `bigint` | 否 | 告警评论的创建时间，Unix 毫秒。 |
| `alarm_id` | `uuid` | 否 | 关联的原始告警 UUID，对应 alarm.id。 |
| `user_id` | `uuid` | 是 | 写入此备注的用户 UUID。 |
| `type` | `character varying(255)` | 否 | 评论类别，用于区分人工备注和系统生成的记录。 |
| `comment` | `character varying(10000)` | 是 | 本条备注或系统事件的内容。 |

分区键：`RANGE (created_time)`。

- `FOREIGN KEY (alarm_id) REFERENCES alarm(id) ON DELETE CASCADE`
- 索引 `CREATE INDEX idx_alarm_comment_alarm_id ON ONLY public.alarm_comment USING btree (alarm_id)`

</details>

<details><summary><code>alarm_info</code> · 含来源和处理人信息的告警 · 视图</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 是 | 告警的 UUID。 |
| `created_time` | `bigint` | 是 | 告警的创建时间，Unix 毫秒。 |
| `ack_ts` | `bigint` | 是 | 告警被确认的时间，Unix 毫秒。 |
| `clear_ts` | `bigint` | 是 | 告警被清除的时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 创建或更新告警时写入的详情，例如告警规则保存的触发值。 |
| `end_ts` | `bigint` | 是 | 此次告警的结束时间，随同一告警的再次触发而更新，Unix 毫秒。实际清除时刻见 clear_ts。 |
| `originator_id` | `uuid` | 是 | 直接产生告警的实体 UUID，配合 originator_type 定位来源。 |
| `originator_type` | `integer` | 是 | 告警来源实体的整数类型代码，现场告警视图以 4 表示资产、5 表示设备。 |
| `propagate` | `boolean` | 是 | 是否沿实体关系向关联对象传播告警。 |
| `severity` | `character varying(255)` | 是 | 告警严重程度，如 CRITICAL、MAJOR 或 WARNING。 |
| `start_ts` | `bigint` | 是 | 此次告警开始发生的时间，Unix 毫秒。 |
| `assign_ts` | `bigint` | 是 | 告警被分配给处理人的时间，Unix 毫秒。 |
| `assignee_id` | `uuid` | 是 | 当前获分配处理该告警的用户 UUID，对应 tb_user.id。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `propagate_relation_types` | `character varying` | 是 | 允许传播告警的关系类型名称列表；上游以逗号分隔多个名称。 |
| `type` | `character varying(255)` | 是 | 告警的业务类型名称，例如“反应釜超温”，用于按同类告警检索。 |
| `propagate_to_owner` | `boolean` | 是 | 是否将告警传播给来源实体的所有者。 |
| `propagate_to_tenant` | `boolean` | 是 | 是否将告警传播给所属租户。 |
| `acknowledged` | `boolean` | 是 | 是否已确认收到告警，用于跟踪人工处理进度。 |
| `cleared` | `boolean` | 是 | 告警是否已清除，用于区分活动告警和已恢复告警。 |
| `status` | `text` | 是 | 由 acknowledged 与 cleared 组合出的状态，可区分活动或已清除、已确认或未确认。 |
| `originator_name` | `character varying` | 是 | 视图根据告警来源的类型和 UUID 查出的名称。 |
| `originator_label` | `character varying` | 是 | 来源实体的显示标签，现场视图按实体种类回退到名称等可显示信息。 |
| `assignee_first_name` | `character varying(255)` | 是 | 告警处理人的名，来自对应用户记录。 |
| `assignee_last_name` | `character varying(255)` | 是 | 告警处理人的姓，来自对应用户记录。 |
| `assignee_email` | `character varying(255)` | 是 | 告警处理人的电子邮箱。 |


</details>

<details><summary><code>alarm_types</code> · 告警类型 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `type` | `character varying(255)` | 否 | 告警的业务类型名称，例如“反应釜超温”，用于按同类告警检索。 |

- `FOREIGN KEY (tenant_id) REFERENCES tenant(id) ON DELETE CASCADE`
- `UNIQUE (tenant_id, type)`

</details>

<details><summary><code>api_key</code> · 用户 API 密钥 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 用户 API 密钥的 UUID。 |
| `created_time` | `bigint` | 否 | 用户 API 密钥的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `user_id` | `uuid` | 是 | 拥有此 API 密钥的用户 UUID。 |
| `value` | `character varying(512)` | 是 | 请求认证时使用的 API 密钥值。 |
| `enabled` | `boolean` | 否 | 平台是否允许继续使用此 API 密钥认证。 |
| `expiration_time` | `bigint` | 是 | 到期时刻，Unix 毫秒。 |
| `description` | `character varying(255)` | 是 | 用户 API 密钥的用途说明，供管理界面展示。 |

- `PRIMARY KEY (id)`
- `UNIQUE (value)`
- 索引 `CREATE INDEX idx_api_key_user_id ON public.api_key USING btree (user_id)`

</details>

<details><summary><code>api_usage_state</code> · API 使用状态记录 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | API 使用状态记录的 UUID。 |
| `created_time` | `bigint` | 否 | API 使用状态记录的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `entity_type` | `character varying(32)` | 是 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `entity_id` | `uuid` | 是 | API 使用状态记录关联的实体 UUID。 |
| `transport` | `character varying(32)` | 是 | 设备传输服务的用量控制状态，表示该功能当前能否继续使用。 |
| `db_storage` | `character varying(32)` | 是 | 数据库存储功能的用量控制状态。 |
| `re_exec` | `character varying(32)` | 是 | 规则引擎执行的用量控制状态。 |
| `js_exec` | `character varying(32)` | 是 | JavaScript 脚本执行的用量控制状态。 |
| `tbel_exec` | `character varying(32)` | 是 | ThingsBoard 表达式语言（TBEL）执行的用量控制状态。 |
| `email_exec` | `character varying(32)` | 是 | 发送电子邮件的用量控制状态。 |
| `sms_exec` | `character varying(32)` | 是 | 发送短信的用量控制状态。 |
| `alarm_exec` | `character varying(32)` | 是 | 创建告警的用量控制状态。 |
| `version` | `bigint` | 是 | API 使用状态记录的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, entity_id)`
- 索引 `CREATE INDEX idx_api_usage_state_entity_id ON public.api_usage_state USING btree (entity_id)`

</details>

<details><summary><code>asset</code> · 资产 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 资产的 UUID。 |
| `created_time` | `bigint` | 否 | 资产的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 资产的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `asset_profile_id` | `uuid` | 否 | 描述该资产的配置档案 UUID，对应 asset_profile.id。 |
| `name` | `character varying(255)` | 是 | 资产的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `type` | `character varying(255)` | 是 | 资产的类型名称，与资产配置档案关联；关联 UUID 见 asset_profile_id。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 资产的持久化修订号，用于区分更新前后的记录。 |

- `FOREIGN KEY (asset_profile_id) REFERENCES asset_profile(id)`
- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, name)`
- `UNIQUE (tenant_id, external_id)`
- 索引 `CREATE INDEX idx_asset_customer_id ON public.asset USING btree (tenant_id, customer_id)`
- 索引 `CREATE INDEX idx_asset_customer_id_and_type ON public.asset USING btree (tenant_id, customer_id, type)`
- 索引 `CREATE INDEX idx_asset_profile_id ON public.asset USING btree (tenant_id, asset_profile_id)`
- 索引 `CREATE INDEX idx_asset_type ON public.asset USING btree (tenant_id, type)`

</details>

<details><summary><code>asset_profile</code> · 资产配置档案 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 资产配置档案的 UUID。 |
| `created_time` | `bigint` | 否 | 资产配置档案的创建时间，Unix 毫秒。 |
| `name` | `character varying(255)` | 是 | 资产配置档案的名称。 |
| `image` | `character varying(1000000)` | 是 | 资产配置档案在界面使用的图片内容或图片引用。 |
| `description` | `character varying` | 是 | 资产配置档案的用途说明，供管理界面展示。 |
| `is_default` | `boolean` | 是 | 是否作为新建对应实体时使用的默认配置档案。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `default_rule_chain_id` | `uuid` | 是 | 此档案指定的默认规则链 UUID，对应 rule_chain.id。 |
| `default_dashboard_id` | `uuid` | 是 | 此档案指定的默认仪表板 UUID，对应 dashboard.id。 |
| `default_queue_name` | `character varying(255)` | 是 | 此档案指定的默认规则引擎队列名称。 |
| `default_edge_rule_chain_id` | `uuid` | 是 | 此档案为 Edge 侧处理指定的默认规则链 UUID。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 资产配置档案的持久化修订号，用于区分更新前后的记录。 |

- `FOREIGN KEY (default_rule_chain_id) REFERENCES rule_chain(id)`
- `FOREIGN KEY (default_dashboard_id) REFERENCES dashboard(id)`
- `FOREIGN KEY (default_edge_rule_chain_id) REFERENCES rule_chain(id)`
- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, name)`

</details>

<details><summary><code>attribute_kv</code> · 实体属性 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `entity_id` | `uuid` | 否 | 拥有该属性的实体 UUID；查询时还要指定属性作用域和属性键。 |
| `attribute_type` | `integer` | 否 | 属性作用域代码。上游定义 1 为客户端、2 为服务端、3 为共享属性。 |
| `attribute_key` | `integer` | 否 | 属性名在 key_dictionary.key_id 中对应的整数编号。 |
| `bool_v` | `boolean` | 是 | 当该值是布尔值时，实际值存放在此列。 |
| `str_v` | `character varying(10000000)` | 是 | 当该值是字符串时，实际文本存放在此列。 |
| `long_v` | `bigint` | 是 | 当该值是整数时，实际整数存放在此列。 |
| `dbl_v` | `double precision` | 是 | 当该值是浮点数时，实际数值存放在此列。 |
| `json_v` | `json` | 是 | 当该值是 JSON 时，结构化内容存放在此列。 |
| `last_update_ts` | `bigint` | 是 | 属性最近一次更新的时间，Unix 毫秒。 |
| `version` | `bigint` | 是 | 实体属性的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (entity_id, attribute_type, attribute_key)`
- 索引 `CREATE INDEX idx_attribute_kv_by_key_and_last_update_ts ON public.attribute_kv USING btree (entity_id, attribute_key, last_update_ts DESC)`

</details>

<details><summary><code>audit_log</code> · 审计记录 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 审计记录的 UUID。 |
| `created_time` | `bigint` | 否 | 审计记录的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `entity_id` | `uuid` | 是 | 审计记录关联的实体 UUID。 |
| `entity_type` | `character varying(255)` | 是 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `entity_name` | `character varying(255)` | 是 | 审计时记录的操作对象名称。 |
| `user_id` | `uuid` | 是 | 执行此次操作的用户 UUID。 |
| `user_name` | `character varying(255)` | 是 | 审计时记录的操作用户名称。 |
| `action_type` | `character varying(255)` | 是 | 操作类别，例如创建、更新或删除实体。 |
| `action_data` | `character varying(1000000)` | 是 | 该次审计操作记录的参数或变更详情。 |
| `action_status` | `character varying(255)` | 是 | 操作执行结果，用于筛选成功或失败的审计记录。 |
| `action_failure_details` | `character varying(1000000)` | 是 | 操作失败时记录的原因或异常详情。 |

分区键：`RANGE (created_time)`。

- 索引 `CREATE INDEX idx_audit_log_id ON ONLY public.audit_log USING btree (id)`
- 索引 `CREATE INDEX idx_audit_log_tenant_id_and_created_time ON ONLY public.audit_log USING btree (tenant_id, created_time DESC)`

</details>

<details><summary><code>calculated_field</code> · 计算字段 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 计算字段的 UUID。 |
| `created_time` | `bigint` | 否 | 计算字段的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `entity_type` | `character varying(32)` | 是 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `entity_id` | `uuid` | 否 | 计算字段关联的实体 UUID。 |
| `type` | `character varying(32)` | 否 | 计算方式的类别，如简单计算或脚本计算。 |
| `name` | `character varying(255)` | 否 | 计算字段的名称。 |
| `configuration_version` | `integer` | 是 | 配置格式的版本号，供对应组件按正确格式解析或迁移配置。 |
| `configuration` | `character varying(1000000)` | 是 | 该计算字段的输入参数、计算规则和输出设置。 |
| `version` | `bigint` | 是 | 计算字段的持久化修订号，用于区分更新前后的记录。 |
| `debug_settings` | `character varying(1024)` | 是 | 此对象的调试记录设置，用于控制运行时采集的调试信息。 |
| `additional_info` | `character varying` | 是 | 计算字段的扩展信息，具体内容由对应功能写入。 |

- `PRIMARY KEY (id)`
- `UNIQUE (entity_id, type, name)`

</details>

<details><summary><code>cf_debug_event</code> · 计算字段调试事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 计算字段调试事件的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 此事件的时间戳，Unix 毫秒。 |
| `entity_id` | `uuid` | 否 | 计算字段调试事件关联的实体 UUID。 |
| `service_id` | `character varying` | 是 | 写入该记录的 ThingsBoard 服务实例标识。 |
| `cf_id` | `uuid` | 否 | 此次调试涉及的计算字段 UUID，对应 calculated_field.id。 |
| `e_entity_id` | `uuid` | 是 | 调试消息关联的实体 UUID，与 e_entity_type 配对。 |
| `e_entity_type` | `character varying` | 是 | 调试消息关联的实体类别。 |
| `e_msg_id` | `uuid` | 是 | 被跟踪的规则引擎消息 UUID。 |
| `e_msg_type` | `character varying` | 是 | 被跟踪的消息类型，如遥测上报或属性更新。 |
| `e_args` | `character varying` | 是 | 此次计算实际使用的输入参数，供重查计算过程。 |
| `e_result` | `character varying` | 是 | 此次计算产生的结果。 |
| `e_error` | `character varying` | 是 | 事件记录的异常或错误详情。 |

分区键：`RANGE (ts)`。

- 索引 `CREATE INDEX idx_cf_debug_event_main ON ONLY public.cf_debug_event USING btree (tenant_id, entity_id, ts DESC NULLS LAST)`

</details>

<details><summary><code>component_descriptor</code> · 平台组件描述 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 平台组件描述的 UUID。 |
| `created_time` | `bigint` | 否 | 平台组件描述的创建时间，Unix 毫秒。 |
| `actions` | `character varying(255)` | 是 | 旧版用于存放规则节点操作。上游已弃用此列，当前描述器将其留空。 |
| `clazz` | `character varying` | 是 | 加载组件实现所用的 Java 类名。 |
| `configuration_descriptor` | `character varying` | 是 | 描述组件可配置选项的数据，供设置界面等使用。 |
| `configuration_version` | `integer` | 是 | 配置格式的版本号，供对应组件按正确格式解析或迁移配置。 |
| `name` | `character varying(255)` | 是 | 平台组件描述的名称。 |
| `scope` | `character varying(255)` | 是 | 规则节点所属的配置层级；上游组件描述使用 TENANT（租户级）。 |
| `type` | `character varying(255)` | 是 | 规则节点的功能类别，如 FILTER（过滤）、TRANSFORMATION（转换）或 ACTION（执行动作）。 |
| `clustering_mode` | `character varying(255)` | 是 | 此组件在集群中如何部署或执行的模式。 |
| `has_queue_name` | `boolean` | 是 | 组件是否支持指定处理队列名称。 |

- `PRIMARY KEY (id)`
- `UNIQUE (clazz)`

</details>

<details><summary><code>customer</code> · 客户 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 客户的 UUID。 |
| `created_time` | `bigint` | 否 | 客户的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 客户的扩展信息，具体内容由对应功能写入。 |
| `address` | `character varying` | 是 | 通信地址第一行。 |
| `address2` | `character varying` | 是 | 通信地址第二行，用于补充楼层、房号等。 |
| `city` | `character varying(255)` | 是 | 地址所在城市。 |
| `country` | `character varying(255)` | 是 | 地址所在国家或地区。 |
| `email` | `character varying(255)` | 是 | 客户的联系邮箱。 |
| `phone` | `character varying(255)` | 是 | 客户的联系电话。 |
| `state` | `character varying(255)` | 是 | 地址所在州、省或行政区。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `title` | `character varying(255)` | 是 | 客户的显示标题。 |
| `zip` | `character varying(255)` | 是 | 通信地址的邮政编码。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `is_public` | `boolean` | 是 | 此记录是否代表用于公开实体的公共客户。 |
| `version` | `bigint` | 是 | 客户的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, title)`
- `UNIQUE (tenant_id, external_id)`

</details>

<details><summary><code>dashboard</code> · 仪表板 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 仪表板的 UUID。 |
| `created_time` | `bigint` | 否 | 仪表板的创建时间，Unix 毫秒。 |
| `configuration` | `character varying` | 是 | 仪表板的序列化定义，包含状态、布局、部件及实体别名等。 |
| `assigned_customers` | `character varying(1000000)` | 是 | 已获分配此仪表板的客户信息集合。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `title` | `character varying(255)` | 是 | 仪表板的显示标题。 |
| `mobile_hide` | `boolean` | 是 | 是否在移动端隐藏此仪表板。 |
| `mobile_order` | `integer` | 是 | 此仪表板在移动端列表中的排序值。 |
| `image` | `character varying(1000000)` | 是 | 仪表板在界面使用的图片内容或图片引用。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 仪表板的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`

</details>

<details><summary><code>device</code> · 设备 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 设备的 UUID。 |
| `created_time` | `bigint` | 否 | 设备的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 设备的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `device_profile_id` | `uuid` | 否 | 关联的设备配置档案 UUID，对应 device_profile.id。 |
| `device_data` | `jsonb` | 是 | 此设备实例的配置数据，包括设备配置和传输配置。 |
| `type` | `character varying(255)` | 是 | 设备类型名称，与设备配置档案关联；关联 UUID 见 device_profile_id。 |
| `name` | `character varying(255)` | 是 | 设备的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `firmware_id` | `uuid` | 是 | 分配的固件升级包 UUID，对应 ota_package.id。 |
| `software_id` | `uuid` | 是 | 分配的软件升级包 UUID，对应 ota_package.id。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 设备的持久化修订号，用于区分更新前后的记录。 |

- `FOREIGN KEY (software_id) REFERENCES ota_package(id)`
- `FOREIGN KEY (device_profile_id) REFERENCES device_profile(id)`
- `FOREIGN KEY (firmware_id) REFERENCES ota_package(id)`
- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, name)`
- 索引 `CREATE INDEX idx_device_customer_id ON public.device USING btree (tenant_id, customer_id)`
- 索引 `CREATE INDEX idx_device_customer_id_and_type ON public.device USING btree (tenant_id, customer_id, type)`
- 索引 `CREATE INDEX idx_device_device_profile_id ON public.device USING btree (tenant_id, device_profile_id)`
- 索引 `CREATE INDEX idx_device_type ON public.device USING btree (tenant_id, type)`

</details>

<details><summary><code>device_credentials</code> · 设备凭据记录 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 设备凭据记录的 UUID。 |
| `created_time` | `bigint` | 否 | 设备凭据记录的创建时间，Unix 毫秒。 |
| `credentials_id` | `character varying` | 是 | 认证时用来查找设备凭据的标识，编码随 credentials_type 而变化。 |
| `credentials_type` | `character varying(255)` | 是 | 设备认证方式，例如访问令牌、MQTT Basic 或 X.509。 |
| `credentials_value` | `character varying` | 是 | 承载所选认证方式所需的凭据数据，格式由 credentials_type 决定。 |
| `device_id` | `uuid` | 是 | 关联的设备 UUID，对应 device.id。 |
| `version` | `bigint` | 是 | 设备凭据记录的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (device_id)`
- `UNIQUE (credentials_id)`

</details>

<details><summary><code>device_info_active_attribute_view</code> · 按属性读取设备活跃状态 · 视图</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 是 | 设备的 UUID。 |
| `created_time` | `bigint` | 是 | 设备的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 设备的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `device_profile_id` | `uuid` | 是 | 关联的设备配置档案 UUID，对应 device_profile.id。 |
| `device_data` | `jsonb` | 是 | 此设备实例的配置数据，包括设备配置和传输配置。 |
| `type` | `character varying(255)` | 是 | 设备类型名称，与设备配置档案关联；关联 UUID 见 device_profile_id。 |
| `name` | `character varying(255)` | 是 | 设备的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `firmware_id` | `uuid` | 是 | 分配的固件升级包 UUID，对应 ota_package.id。 |
| `software_id` | `uuid` | 是 | 分配的软件升级包 UUID，对应 ota_package.id。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 设备的持久化修订号，用于区分更新前后的记录。 |
| `customer_title` | `character varying(255)` | 是 | 设备所属客户在界面上的名称。 |
| `customer_is_public` | `boolean` | 是 | 设备归属的客户是否为公共客户。 |
| `device_profile_name` | `character varying(255)` | 是 | 设备配置档案的显示名称，现场视图取自 device.type。 |
| `active` | `boolean` | 是 | 设备的活跃标志，取服务端属性 active 的布尔值；缺少该值时返回 false。 |


</details>

<details><summary><code>device_info_active_ts_view</code> · 按最新遥测读取设备活跃状态 · 视图</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 是 | 设备的 UUID。 |
| `created_time` | `bigint` | 是 | 设备的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 设备的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `device_profile_id` | `uuid` | 是 | 关联的设备配置档案 UUID，对应 device_profile.id。 |
| `device_data` | `jsonb` | 是 | 此设备实例的配置数据，包括设备配置和传输配置。 |
| `type` | `character varying(255)` | 是 | 设备类型名称，与设备配置档案关联；关联 UUID 见 device_profile_id。 |
| `name` | `character varying(255)` | 是 | 设备的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `firmware_id` | `uuid` | 是 | 分配的固件升级包 UUID，对应 ota_package.id。 |
| `software_id` | `uuid` | 是 | 分配的软件升级包 UUID，对应 ota_package.id。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 设备的持久化修订号，用于区分更新前后的记录。 |
| `customer_title` | `character varying(255)` | 是 | 设备所属客户在界面上的名称。 |
| `customer_is_public` | `boolean` | 是 | 设备归属的客户是否为公共客户。 |
| `device_profile_name` | `character varying(255)` | 是 | 设备配置档案的显示名称，现场视图取自 device.type。 |
| `active` | `boolean` | 是 | 设备的活跃标志，取最新遥测 active 的布尔值；缺少该值时返回 false。 |


</details>

<details><summary><code>device_info_view</code> · 设备信息 · 视图</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 是 | 设备的 UUID。 |
| `created_time` | `bigint` | 是 | 设备的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 设备的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `device_profile_id` | `uuid` | 是 | 关联的设备配置档案 UUID，对应 device_profile.id。 |
| `device_data` | `jsonb` | 是 | 此设备实例的配置数据，包括设备配置和传输配置。 |
| `type` | `character varying(255)` | 是 | 设备类型名称，与设备配置档案关联；关联 UUID 见 device_profile_id。 |
| `name` | `character varying(255)` | 是 | 设备的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `firmware_id` | `uuid` | 是 | 分配的固件升级包 UUID，对应 ota_package.id。 |
| `software_id` | `uuid` | 是 | 分配的软件升级包 UUID，对应 ota_package.id。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 设备的持久化修订号，用于区分更新前后的记录。 |
| `customer_title` | `character varying(255)` | 是 | 设备所属客户在界面上的名称。 |
| `customer_is_public` | `boolean` | 是 | 设备归属的客户是否为公共客户。 |
| `device_profile_name` | `character varying(255)` | 是 | 设备配置档案的显示名称，现场视图取自 device.type。 |
| `active` | `boolean` | 是 | 现场视图从 device_info_active_attribute_view 读取服务端属性 active；缺少该值时返回 false。 |


</details>

<details><summary><code>device_profile</code> · 设备配置档案 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 设备配置档案的 UUID。 |
| `created_time` | `bigint` | 否 | 设备配置档案的创建时间，Unix 毫秒。 |
| `name` | `character varying(255)` | 是 | 设备配置档案的名称。 |
| `type` | `character varying(255)` | 是 | 设备配置档案的功能类型；通信协议另见 transport_type。 |
| `image` | `character varying(1000000)` | 是 | 设备配置档案在界面使用的图片内容或图片引用。 |
| `transport_type` | `character varying(255)` | 是 | 设备与平台通信时使用的传输类型，如 MQTT。 |
| `provision_type` | `character varying(255)` | 是 | 新设备自动预配时采用的认证或注册方式。 |
| `profile_data` | `jsonb` | 是 | 档案内的设备配置、传输设置、预配参数和告警规则等。 |
| `description` | `character varying` | 是 | 设备配置档案的用途说明，供管理界面展示。 |
| `is_default` | `boolean` | 是 | 是否作为新建对应实体时使用的默认配置档案。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `firmware_id` | `uuid` | 是 | 分配的固件升级包 UUID，对应 ota_package.id。 |
| `software_id` | `uuid` | 是 | 分配的软件升级包 UUID，对应 ota_package.id。 |
| `default_rule_chain_id` | `uuid` | 是 | 此档案指定的默认规则链 UUID，对应 rule_chain.id。 |
| `default_dashboard_id` | `uuid` | 是 | 此档案指定的默认仪表板 UUID，对应 dashboard.id。 |
| `default_queue_name` | `character varying(255)` | 是 | 此档案指定的默认规则引擎队列名称。 |
| `provision_device_key` | `character varying` | 是 | 自动预配请求使用的设备档案查找键。 |
| `default_edge_rule_chain_id` | `uuid` | 是 | 此档案为 Edge 侧处理指定的默认规则链 UUID。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 设备配置档案的持久化修订号，用于区分更新前后的记录。 |

- `FOREIGN KEY (firmware_id) REFERENCES ota_package(id)`
- `FOREIGN KEY (software_id) REFERENCES ota_package(id)`
- `FOREIGN KEY (default_edge_rule_chain_id) REFERENCES rule_chain(id)`
- `FOREIGN KEY (default_rule_chain_id) REFERENCES rule_chain(id)`
- `FOREIGN KEY (default_dashboard_id) REFERENCES dashboard(id)`
- `PRIMARY KEY (id)`
- `UNIQUE (provision_device_key)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, name)`

</details>

<details><summary><code>domain</code> · 登录域名 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 登录域名的 UUID。 |
| `created_time` | `bigint` | 否 | 登录域名的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `name` | `character varying(255)` | 是 | 此登录入口使用的域名。 |
| `oauth2_enabled` | `boolean` | 是 | 是否允许在此条记录对应的入口使用 OAuth 2.0 登录。 |
| `edge_enabled` | `boolean` | 是 | 是否将此域名的 OAuth 登录设置传播到 Edge。 |

- `PRIMARY KEY (id)`
- `UNIQUE (name)`

</details>

<details><summary><code>domain_oauth2_client</code> · 域名与 OAuth 客户端关联 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `domain_id` | `uuid` | 否 | 绑定 OAuth 客户端的域名 UUID，对应 domain.id。 |
| `oauth2_client_id` | `uuid` | 否 | 此入口可用的 OAuth 客户端配置 UUID，对应 oauth2_client.id。 |

- `FOREIGN KEY (domain_id) REFERENCES domain(id) ON DELETE CASCADE`
- `FOREIGN KEY (oauth2_client_id) REFERENCES oauth2_client(id) ON DELETE CASCADE`

</details>

<details><summary><code>edge</code> · Edge 实例 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | Edge 实例的 UUID。 |
| `created_time` | `bigint` | 否 | Edge 实例的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | Edge 实例的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `root_rule_chain_id` | `uuid` | 是 | 此 Edge 实例的根规则链 UUID。 |
| `type` | `character varying(255)` | 是 | 对 Edge 实例进行业务分类的类型名称。 |
| `name` | `character varying(255)` | 是 | Edge 实例的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `routing_key` | `character varying(255)` | 是 | 平台识别和路由到此 Edge 所用的连接标识。 |
| `secret` | `character varying(255)` | 是 | Edge 与平台建立连接时使用的认证密钥。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `version` | `bigint` | 是 | Edge 实例的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (routing_key)`
- `UNIQUE (tenant_id, name)`

</details>

<details><summary><code>edge_active_attribute_view</code> · 具有活跃属性的 Edge 实例 · 视图</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 是 | Edge 实例的 UUID。 |
| `created_time` | `bigint` | 是 | Edge 实例的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | Edge 实例的扩展信息，具体内容由对应功能写入。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `root_rule_chain_id` | `uuid` | 是 | 此 Edge 实例的根规则链 UUID。 |
| `type` | `character varying(255)` | 是 | 对 Edge 实例进行业务分类的类型名称。 |
| `name` | `character varying(255)` | 是 | Edge 实例的名称。 |
| `label` | `character varying(255)` | 是 | 界面展示的辅助标签，可与实体名称不同。 |
| `routing_key` | `character varying(255)` | 是 | 平台识别和路由到此 Edge 所用的连接标识。 |
| `secret` | `character varying(255)` | 是 | Edge 与平台建立连接时使用的认证密钥。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `version` | `bigint` | 是 | Edge 实例的持久化修订号，用于区分更新前后的记录。 |


</details>

<details><summary><code>edge_event</code> · Edge 同步事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `seq_id` | `integer` | 否 | Edge 事件的顺序号，用于有序读取待同步事件。 |
| `id` | `uuid` | 否 | Edge 同步事件的 UUID。 |
| `created_time` | `bigint` | 否 | Edge 同步事件的创建时间，Unix 毫秒。 |
| `edge_id` | `uuid` | 是 | 该同步事件所属的 Edge 实例 UUID。 |
| `edge_event_type` | `character varying(255)` | 是 | 参与 Edge 同步的对象或事件类别。 |
| `edge_event_uid` | `character varying(255)` | 是 | Edge 同步使用的事件标识字符串。 |
| `entity_id` | `uuid` | 是 | Edge 同步事件关联的实体 UUID。 |
| `edge_event_action` | `character varying(255)` | 是 | 需要在 Edge 同步的动作，例如新增、更新或删除。 |
| `body` | `character varying(10000000)` | 是 | 需要同步到 Edge 的事件载荷，内容随事件类别和动作而变。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 上游从事件 UUID 提取的 Unix 毫秒时间。 |

分区键：`RANGE (created_time)`。

- 索引 `CREATE INDEX idx_edge_event_id ON ONLY public.edge_event USING btree (id)`
- 索引 `CREATE INDEX idx_edge_event_tenant_id_and_created_time ON ONLY public.edge_event USING btree (tenant_id, created_time DESC)`
- 索引 `CREATE INDEX idx_edge_event_tenant_id_edge_id_created_time ON ONLY public.edge_event USING btree (tenant_id, edge_id, created_time DESC)`

</details>

<details><summary><code>entity_alarm</code> · 实体与告警关联 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `entity_type` | `character varying(32)` | 是 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `entity_id` | `uuid` | 否 | 受此告警影响并可据此检索告警的实体 UUID。直接产生告警的对象见 alarm.originator_id。 |
| `created_time` | `bigint` | 否 | 实体与告警关联的创建时间，Unix 毫秒。 |
| `alarm_type` | `character varying(255)` | 否 | 关联告警的业务类型名称，用于按类型查找受影响实体。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `alarm_id` | `uuid` | 否 | 关联的原始告警 UUID，对应 alarm.id。 |

- `FOREIGN KEY (alarm_id) REFERENCES alarm(id) ON DELETE CASCADE`
- `PRIMARY KEY (entity_id, alarm_id)`
- 索引 `CREATE INDEX idx_entity_alarm_alarm_id ON public.entity_alarm USING btree (alarm_id)`
- 索引 `CREATE INDEX idx_entity_alarm_created_time ON public.entity_alarm USING btree (tenant_id, entity_id, created_time DESC)`
- 索引 `CREATE INDEX idx_entity_alarm_entity_id_alarm_type_created_time_alarm_id ON public.entity_alarm USING btree (tenant_id, entity_id, alarm_type, created_time DESC) INCLUDE (alarm_id)`

</details>

<details><summary><code>entity_view</code> · 实体视图 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 实体视图的 UUID。 |
| `created_time` | `bigint` | 否 | 实体视图的创建时间，Unix 毫秒。 |
| `entity_id` | `uuid` | 是 | 为此视图提供数据的源实体 UUID，与 entity_type 配对。 |
| `entity_type` | `character varying(255)` | 是 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `type` | `character varying(255)` | 是 | 该实体视图的业务类型名称。 |
| `name` | `character varying(255)` | 是 | 实体视图的名称。 |
| `keys` | `character varying(10000000)` | 是 | 实体视图对外暴露的属性键和遥测键配置。 |
| `start_ts` | `bigint` | 是 | 该视图允许访问的时序数据起始时刻，Unix 毫秒。 |
| `end_ts` | `bigint` | 是 | 该视图允许访问的时序数据结束时刻，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 实体视图的扩展信息，具体内容由对应功能写入。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 实体视图的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`

</details>

<details><summary><code>error_event</code> · 错误事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 错误事件的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 此事件的时间戳，Unix 毫秒。 |
| `entity_id` | `uuid` | 否 | 错误事件关联的实体 UUID。 |
| `service_id` | `character varying` | 否 | 写入该记录的 ThingsBoard 服务实例标识。 |
| `e_method` | `character varying` | 否 | 发生错误的方法或操作名。 |
| `e_error` | `character varying` | 是 | 事件记录的异常或错误详情。 |

分区键：`RANGE (ts)`。

- 索引 `CREATE INDEX idx_error_event_main ON ONLY public.error_event USING btree (tenant_id, entity_id, ts DESC NULLS LAST)`

</details>

<details><summary><code>job</code> · 后台任务 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 后台任务的 UUID。 |
| `created_time` | `bigint` | 否 | 后台任务的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `type` | `character varying` | 否 | 任务类别，用于确定由哪类后台处理器执行。 |
| `key` | `character varying` | 否 | 应用为此任务分配的业务查找键。 |
| `entity_id` | `uuid` | 否 | 后台任务关联的实体 UUID。 |
| `entity_type` | `character varying` | 否 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `status` | `character varying` | 否 | 任务的当前执行状态，供查询进度或结果。 |
| `configuration` | `character varying` | 否 | 指定任务要执行的工作及所需参数。 |
| `result` | `character varying` | 是 | 后台任务的执行结果及结果详情。 |

- `PRIMARY KEY (id)`
- 索引 `CREATE INDEX idx_job_tenant_id ON public.job USING btree (tenant_id)`

</details>

<details><summary><code>key_dictionary</code> · 属性和遥测键字典 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `key` | `character varying(255)` | 否 | 属性或遥测键的文本名称，例如 temperature；对应的整数编号见 key_id。 |
| `key_id` | `integer` | 否 | 属性名或遥测键名的整数编号，供 attribute_kv、ts_kv 和 ts_kv_latest 存储与查询使用。 |

- `PRIMARY KEY (key)`
- `UNIQUE (key_id)`

</details>

<details><summary><code>lc_event</code> · 生命周期事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 生命周期事件的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 此事件的时间戳，Unix 毫秒。 |
| `entity_id` | `uuid` | 否 | 生命周期事件关联的实体 UUID。 |
| `service_id` | `character varying` | 否 | 写入该记录的 ThingsBoard 服务实例标识。 |
| `e_type` | `character varying` | 否 | 本次事件记录的操作或阶段类型。 |
| `e_success` | `boolean` | 否 | 此次生命周期操作是否成功。 |
| `e_error` | `character varying` | 是 | 事件记录的异常或错误详情。 |

分区键：`RANGE (ts)`。

- 索引 `CREATE INDEX idx_lc_event_main ON ONLY public.lc_event USING btree (tenant_id, entity_id, ts DESC NULLS LAST)`

</details>

<details><summary><code>mobile_app</code> · 移动应用 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 移动应用的 UUID。 |
| `created_time` | `bigint` | 否 | 移动应用的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `pkg_name` | `character varying(255)` | 是 | 应用在移动平台上的包标识，用于匹配安装的客户端。 |
| `title` | `character varying(255)` | 是 | 移动应用的显示标题。 |
| `app_secret` | `character varying(2048)` | 是 | 此移动应用向平台证明身份时使用的密钥。 |
| `platform_type` | `character varying(32)` | 是 | 移动应用的目标操作系统，如 Android 或 iOS。 |
| `status` | `character varying(32)` | 是 | 移动应用的发布状态，包括草稿、已发布、已弃用和已暂停。 |
| `version_info` | `character varying(100000)` | 是 | 移动应用的版本信息与更新配置。 |
| `store_info` | `character varying(16384)` | 是 | 此应用的商店发布信息，例如用于跳转的商店地址。 |

- `PRIMARY KEY (id)`
- `UNIQUE (pkg_name, platform_type)`

</details>

<details><summary><code>mobile_app_bundle</code> · 移动应用组合 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 移动应用组合的 UUID。 |
| `created_time` | `bigint` | 否 | 移动应用组合的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `title` | `character varying(255)` | 是 | 移动应用组合的显示标题。 |
| `description` | `character varying(1024)` | 是 | 移动应用组合的用途说明，供管理界面展示。 |
| `android_app_id` | `uuid` | 是 | 组合中的 Android 应用 UUID，对应 mobile_app.id。 |
| `ios_app_id` | `uuid` | 是 | 组合中的 iOS 应用 UUID，对应 mobile_app.id。 |
| `layout_config` | `character varying(16384)` | 是 | 此应用组合在移动端采用的界面布局配置。 |
| `oauth2_enabled` | `boolean` | 是 | 是否允许在此条记录对应的入口使用 OAuth 2.0 登录。 |

- `FOREIGN KEY (ios_app_id) REFERENCES mobile_app(id) ON DELETE SET NULL`
- `FOREIGN KEY (android_app_id) REFERENCES mobile_app(id) ON DELETE SET NULL`
- `PRIMARY KEY (id)`
- `UNIQUE (ios_app_id)`
- `UNIQUE (android_app_id)`
- 索引 `CREATE INDEX mobile_app_bundle_tenant_id ON public.mobile_app_bundle USING btree (tenant_id)`

</details>

<details><summary><code>mobile_app_bundle_oauth2_client</code> · 移动应用组合与 OAuth 客户端关联 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `mobile_app_bundle_id` | `uuid` | 否 | 关联的移动应用组合 UUID，对应 mobile_app_bundle.id。 |
| `oauth2_client_id` | `uuid` | 否 | 此入口可用的 OAuth 客户端配置 UUID，对应 oauth2_client.id。 |

- `FOREIGN KEY (oauth2_client_id) REFERENCES oauth2_client(id) ON DELETE CASCADE`
- `FOREIGN KEY (mobile_app_bundle_id) REFERENCES mobile_app_bundle(id) ON DELETE CASCADE`

</details>

<details><summary><code>notification</code> · 收件人通知 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 收件人通知的 UUID。 |
| `created_time` | `bigint` | 否 | 收件人通知的创建时间，Unix 毫秒。 |
| `request_id` | `uuid` | 是 | 生成此通知的发送请求 UUID，对应 notification_request.id。 |
| `recipient_id` | `uuid` | 否 | 此条通知的接收用户 UUID。 |
| `type` | `character varying(50)` | 否 | 该条通知的业务类型。 |
| `delivery_method` | `character varying(50)` | 否 | 发送通知的渠道，如站内通知或邮件。 |
| `subject` | `character varying(255)` | 是 | 呈现给接收人的通知标题。 |
| `body` | `character varying(1000)` | 否 | 发送给接收人的通知正文。 |
| `additional_config` | `character varying(1000)` | 是 | 此条通知附带的显示或交互选项。 |
| `status` | `character varying(32)` | 是 | 此接收人的通知状态。上游定义 SENT（已发送）和 READ（已读）。 |

分区键：`RANGE (created_time)`。

- 索引 `CREATE INDEX idx_notification_delivery_method_recipient_id_created_time ON ONLY public.notification USING btree (delivery_method, recipient_id, created_time DESC)`
- 索引 `CREATE INDEX idx_notification_delivery_method_recipient_id_unread ON ONLY public.notification USING btree (delivery_method, recipient_id) WHERE ((status)::text <> 'READ'::text)`
- 索引 `CREATE INDEX idx_notification_id ON ONLY public.notification USING btree (id)`
- 索引 `CREATE INDEX idx_notification_notification_request_id ON ONLY public.notification USING btree (request_id)`

</details>

<details><summary><code>notification_request</code> · 通知发送请求 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 通知发送请求的 UUID。 |
| `created_time` | `bigint` | 否 | 通知发送请求的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `targets` | `character varying(10000)` | 否 | 本次发送请求所选的通知目标 UUID 列表，对应 notification_target.id。 |
| `template_id` | `uuid` | 是 | 所选通知模板 UUID，对应 notification_template.id。 |
| `template` | `character varying(10000000)` | 是 | 本次发送请求直接携带的通知模板内容。 |
| `info` | `character varying(1000000)` | 是 | 触发通知的业务信息，用于填充消息模板。 |
| `additional_config` | `character varying(1000)` | 是 | 控制本次发送请求行为的补充配置。 |
| `originator_entity_id` | `uuid` | 是 | 触发通知的实体 UUID，与 originator_entity_type 配对。 |
| `originator_entity_type` | `character varying(32)` | 是 | 触发通知的实体类别。 |
| `rule_id` | `uuid` | 是 | 发起此次发送的通知规则 UUID，对应 notification_rule.id。 |
| `status` | `character varying(32)` | 是 | 整个发送请求的处理状态，供跟踪发送进度。 |
| `stats` | `character varying(10000)` | 是 | 此次请求的发送统计，记录通知处理结果的汇总。 |

- `PRIMARY KEY (id)`
- 索引 `CREATE INDEX idx_notification_request_rule_id_originator_entity_id ON public.notification_request USING btree (rule_id, originator_entity_id) WHERE ((originator_entity_type)::text = 'ALARM'::text)`
- 索引 `CREATE INDEX idx_notification_request_status ON public.notification_request USING btree (status) WHERE ((status)::text = 'SCHEDULED'::text)`
- 索引 `CREATE INDEX idx_notification_request_tenant_id ON public.notification_request USING btree (tenant_id)`
- 索引 `CREATE INDEX idx_notification_request_tenant_id_user_created_time ON public.notification_request USING btree (tenant_id, created_time DESC) WHERE ((originator_entity_type)::text = 'USER'::text)`

</details>

<details><summary><code>notification_rule</code> · 通知规则 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 通知规则的 UUID。 |
| `created_time` | `bigint` | 否 | 通知规则的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `name` | `character varying(255)` | 否 | 通知规则的名称。 |
| `enabled` | `boolean` | 否 | 平台是否启用此规则并按其触发条件发送通知。 |
| `template_id` | `uuid` | 否 | 所选通知模板 UUID，对应 notification_template.id。 |
| `trigger_type` | `character varying(50)` | 否 | 触发发送的业务事件类别。 |
| `trigger_config` | `character varying(1000)` | 否 | 判断此规则何时触发的条件配置。 |
| `recipients_config` | `character varying(10000)` | 否 | 此规则选择收件人或通知目标的配置。 |
| `additional_config` | `character varying(255)` | 是 | 此规则在触发条件和接收人之外的附加行为配置。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |

- `FOREIGN KEY (template_id) REFERENCES notification_template(id)`
- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, name)`
- `UNIQUE (tenant_id, external_id)`
- 索引 `CREATE INDEX idx_notification_rule_tenant_id_trigger_type_created_time ON public.notification_rule USING btree (tenant_id, trigger_type, created_time DESC)`

</details>

<details><summary><code>notification_target</code> · 通知目标 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 通知目标的 UUID。 |
| `created_time` | `bigint` | 否 | 通知目标的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `name` | `character varying(255)` | 否 | 通知目标的名称。 |
| `configuration` | `character varying(10000)` | 否 | 如何选择此目标的接收人，例如按用户或用户组筛选。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, name)`
- 索引 `CREATE INDEX idx_notification_target_tenant_id_created_time ON public.notification_target USING btree (tenant_id, created_time DESC)`

</details>

<details><summary><code>notification_template</code> · 通知模板 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 通知模板的 UUID。 |
| `created_time` | `bigint` | 否 | 通知模板的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `name` | `character varying(255)` | 否 | 通知模板的名称。 |
| `notification_type` | `character varying(50)` | 否 | 此模板适用的通知业务类别。 |
| `configuration` | `character varying(10000000)` | 否 | 各发送渠道使用的消息内容模板和渠道选项。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, name)`
- 索引 `CREATE INDEX idx_notification_template_tenant_id_created_time ON public.notification_template USING btree (tenant_id, created_time DESC)`

</details>

<details><summary><code>oauth2_client</code> · OAuth 客户端注册配置 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | OAuth 客户端注册配置的 UUID。 |
| `created_time` | `bigint` | 否 | OAuth 客户端注册配置的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `title` | `character varying(100)` | 否 | OAuth 客户端注册配置的显示标题。 |
| `additional_info` | `character varying` | 是 | OAuth 客户端注册配置的扩展信息，具体内容由对应功能写入。 |
| `client_id` | `character varying(255)` | 是 | 身份提供方分配给 ThingsBoard 的 OAuth 客户端标识。 |
| `client_secret` | `character varying(2048)` | 是 | ThingsBoard 向身份提供方认证时使用的客户端密钥。 |
| `authorization_uri` | `character varying(255)` | 是 | 浏览器发起 OAuth 授权请求时跳转的提供方地址。 |
| `token_uri` | `character varying(255)` | 是 | 用授权码换取令牌等操作使用的提供方地址。 |
| `scope` | `character varying(255)` | 是 | 向身份提供方申请的 OAuth 权限范围，如 openid 或 email。 |
| `platforms` | `character varying(255)` | 是 | 允许使用该客户端登录的平台范围。 |
| `user_info_uri` | `character varying(255)` | 是 | 携带访问令牌读取用户资料的提供方地址。 |
| `user_name_attribute_name` | `character varying(255)` | 是 | 提供方用户资料中充当用户标识的属性名。 |
| `jwk_set_uri` | `character varying(255)` | 是 | 提供方公布验签公钥集合（JWKS）的地址。 |
| `client_authentication_method` | `character varying(255)` | 是 | 客户端在令牌端点证明自身身份的方式。 |
| `login_button_label` | `character varying(255)` | 是 | 登录页上此身份提供方按钮的文字。 |
| `login_button_icon` | `character varying(255)` | 是 | 此身份提供方登录按钮的图标。 |
| `allow_user_creation` | `boolean` | 是 | 首次外部登录时，是否允许在 ThingsBoard 创建对应用户。 |
| `activate_user` | `boolean` | 是 | 外部登录创建本地用户时，是否将其激活。 |
| `type` | `character varying(31)` | 是 | 将外部用户资料映射为 ThingsBoard 用户的映射器类型。 |
| `basic_email_attribute_key` | `character varying(31)` | 是 | 基本映射器从外部用户资料读取邮箱的属性名。 |
| `basic_first_name_attribute_key` | `character varying(31)` | 是 | 基本映射器读取用户名字的属性名。 |
| `basic_last_name_attribute_key` | `character varying(31)` | 是 | 基本映射器读取用户姓氏的属性名。 |
| `basic_tenant_name_strategy` | `character varying(31)` | 是 | 基本映射器确定用户所属租户名称的策略。 |
| `basic_tenant_name_pattern` | `character varying(255)` | 是 | 按外部资料生成租户名称时使用的匹配或格式表达式。 |
| `basic_customer_name_pattern` | `character varying(255)` | 是 | 按外部资料生成客户名称时使用的表达式。 |
| `basic_default_dashboard_name` | `character varying(255)` | 是 | 为映射后的用户选取默认仪表板时使用的名称。 |
| `basic_always_full_screen` | `boolean` | 是 | 是否默认以全屏模式展示映射器指定的仪表板。 |
| `custom_url` | `character varying(255)` | 是 | 自定义用户映射服务的 HTTP 地址。 |
| `custom_username` | `character varying(255)` | 是 | 调用自定义用户映射服务时使用的认证用户名。 |
| `custom_password` | `character varying(255)` | 是 | 调用自定义用户映射服务时使用的认证密码。 |
| `custom_send_token` | `boolean` | 是 | 是否将外部访问令牌传给自定义用户映射服务。 |

- `PRIMARY KEY (id)`

</details>

<details><summary><code>oauth2_client_registration_template</code> · OAuth 客户端注册模板 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | OAuth 客户端注册模板的 UUID。 |
| `created_time` | `bigint` | 否 | OAuth 客户端注册模板的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | OAuth 客户端注册模板的扩展信息，具体内容由对应功能写入。 |
| `provider_id` | `character varying(255)` | 是 | 此注册模板对应的 OAuth 身份提供方标识。 |
| `authorization_uri` | `character varying(255)` | 是 | 浏览器发起 OAuth 授权请求时跳转的提供方地址。 |
| `token_uri` | `character varying(255)` | 是 | 用授权码换取令牌等操作使用的提供方地址。 |
| `scope` | `character varying(255)` | 是 | 向身份提供方申请的 OAuth 权限范围，如 openid 或 email。 |
| `user_info_uri` | `character varying(255)` | 是 | 携带访问令牌读取用户资料的提供方地址。 |
| `user_name_attribute_name` | `character varying(255)` | 是 | 提供方用户资料中充当用户标识的属性名。 |
| `jwk_set_uri` | `character varying(255)` | 是 | 提供方公布验签公钥集合（JWKS）的地址。 |
| `client_authentication_method` | `character varying(255)` | 是 | 客户端在令牌端点证明自身身份的方式。 |
| `type` | `character varying(31)` | 是 | 将外部用户资料映射为 ThingsBoard 用户的映射器类型。 |
| `basic_email_attribute_key` | `character varying(31)` | 是 | 基本映射器从外部用户资料读取邮箱的属性名。 |
| `basic_first_name_attribute_key` | `character varying(31)` | 是 | 基本映射器读取用户名字的属性名。 |
| `basic_last_name_attribute_key` | `character varying(31)` | 是 | 基本映射器读取用户姓氏的属性名。 |
| `basic_tenant_name_strategy` | `character varying(31)` | 是 | 基本映射器确定用户所属租户名称的策略。 |
| `basic_tenant_name_pattern` | `character varying(255)` | 是 | 按外部资料生成租户名称时使用的匹配或格式表达式。 |
| `basic_customer_name_pattern` | `character varying(255)` | 是 | 按外部资料生成客户名称时使用的表达式。 |
| `basic_default_dashboard_name` | `character varying(255)` | 是 | 为映射后的用户选取默认仪表板时使用的名称。 |
| `basic_always_full_screen` | `boolean` | 是 | 是否默认以全屏模式展示映射器指定的仪表板。 |
| `comment` | `character varying` | 是 | 此提供方注册模板附带的配置备注。 |
| `login_button_icon` | `character varying(255)` | 是 | 此身份提供方登录按钮的图标。 |
| `login_button_label` | `character varying(255)` | 是 | 登录页上此身份提供方按钮的文字。 |
| `help_link` | `character varying(255)` | 是 | 配置此身份提供方时可打开的帮助文档链接。 |

- `PRIMARY KEY (id)`
- `UNIQUE (provider_id)`

</details>

<details><summary><code>ota_package</code> · OTA 升级包 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | OTA 升级包的 UUID。 |
| `created_time` | `bigint` | 否 | OTA 升级包的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `device_profile_id` | `uuid` | 是 | 关联的设备配置档案 UUID，对应 device_profile.id。 |
| `type` | `character varying(32)` | 否 | 此包分发的是设备固件还是软件。 |
| `title` | `character varying(255)` | 否 | OTA 升级包的显示标题。 |
| `version` | `character varying(255)` | 否 | 提供给设备识别升级目标的软件或固件版本字符串。 |
| `tag` | `character varying(255)` | 是 | OTA 包的标签，用于识别发布的升级包。 |
| `url` | `character varying(255)` | 是 | 设备可获取 OTA 升级文件的地址。 |
| `file_name` | `character varying(255)` | 是 | 上传文件的文件名。 |
| `content_type` | `character varying(255)` | 是 | OTA 文件的媒体类型（MIME type）。 |
| `checksum_algorithm` | `character varying(32)` | 是 | 计算升级文件校验值所用的算法。 |
| `checksum` | `character varying(1020)` | 是 | 按 checksum_algorithm 算出的校验值，供验证升级文件完整性。 |
| `data` | `oid` | 是 | 将文件存入数据库时保存的升级包二进制内容。 |
| `data_size` | `bigint` | 是 | 升级文件大小，单位为字节。 |
| `additional_info` | `character varying` | 是 | OTA 升级包的扩展信息，具体内容由对应功能写入。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |

- `FOREIGN KEY (device_profile_id) REFERENCES device_profile(id) ON DELETE CASCADE`
- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, title, version)`

</details>

<details><summary><code>qr_code_settings</code> · 移动应用二维码配置 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 移动应用二维码配置的 UUID。 |
| `created_time` | `bigint` | 否 | 移动应用二维码配置的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `use_default_app` | `boolean` | 是 | 二维码是否指向平台默认移动应用。 |
| `android_enabled` | `boolean` | 是 | 二维码设置中是否提供 Google Play 下载链接。 |
| `ios_enabled` | `boolean` | 是 | 二维码设置中是否提供 Apple App Store 下载链接。 |
| `mobile_app_bundle_id` | `uuid` | 是 | 关联的移动应用组合 UUID，对应 mobile_app_bundle.id。 |
| `qr_code_config` | `character varying(100000)` | 是 | 用于生成移动应用二维码及相关页面的选项。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id)`

</details>

<details><summary><code>queue</code> · 规则引擎队列 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 规则引擎队列的 UUID。 |
| `created_time` | `bigint` | 否 | 规则引擎队列的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `name` | `character varying(255)` | 是 | 规则引擎队列的名称。 |
| `topic` | `character varying(255)` | 是 | 此逻辑队列发送和消费消息所用的主题名称。 |
| `poll_interval` | `integer` | 是 | 消费者轮询队列的间隔，单位为毫秒。 |
| `partitions` | `integer` | 是 | 此逻辑队列的分区数。 |
| `consumer_per_partition` | `boolean` | 是 | 是否为每个分区单独使用消费者。 |
| `pack_processing_timeout` | `bigint` | 是 | 处理一批消息允许等待的时间，单位为毫秒。 |
| `submit_strategy` | `character varying(255)` | 是 | 如何把一批消息提交给规则引擎处理，例如顺序或并行提交。 |
| `processing_strategy` | `character varying(255)` | 是 | 一批消息处理失败或超时后采用的处理策略。 |
| `additional_info` | `character varying` | 是 | 规则引擎队列的扩展信息，具体内容由对应功能写入。 |

- `PRIMARY KEY (id)`

</details>

<details><summary><code>queue_stats</code> · 队列统计记录 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 队列统计记录的 UUID。 |
| `created_time` | `bigint` | 否 | 队列统计记录的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `queue_name` | `character varying(255)` | 否 | 此记录对应的规则引擎队列名称。 |
| `service_id` | `character varying(255)` | 否 | 写入该记录的 ThingsBoard 服务实例标识。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, queue_name, service_id)`

</details>

<details><summary><code>relation</code> · 实体关系 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `from_id` | `uuid` | 否 | 关系起点实体的 UUID，与 from_type 配对。 |
| `from_type` | `character varying(255)` | 否 | 关系起点实体的类型，如 ASSET。 |
| `to_id` | `uuid` | 否 | 关系终点实体的 UUID，与 to_type 配对。 |
| `to_type` | `character varying(255)` | 否 | 关系终点实体的类型，如 DEVICE。 |
| `relation_type_group` | `character varying(255)` | 否 | 关系所属的分组，用于区分通用实体关系与规则链等专用关系。 |
| `relation_type` | `character varying(255)` | 否 | 有方向的关系名称，例如从资产到设备的 Contains。 |
| `additional_info` | `character varying` | 是 | 实体关系的扩展信息，具体内容由对应功能写入。 |
| `version` | `bigint` | 是 | 实体关系的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (from_id, from_type, relation_type_group, relation_type, to_id, to_type)`
- 索引 `CREATE INDEX idx_relation_from_id ON public.relation USING btree (relation_type_group, from_type, from_id)`
- 索引 `CREATE INDEX idx_relation_to_id ON public.relation USING btree (relation_type_group, to_type, to_id)`

</details>

<details><summary><code>resource</code> · 平台资源 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 平台资源的 UUID。 |
| `created_time` | `bigint` | 否 | 平台资源的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `title` | `character varying(255)` | 否 | 平台资源的显示标题。 |
| `resource_type` | `character varying(32)` | 否 | 资源的大类，用于选择处理及展示方式。 |
| `resource_sub_type` | `character varying(32)` | 是 | 同一资源大类下的细分类别。 |
| `resource_key` | `character varying(255)` | 否 | 平台在租户和资源类型范围内查找此资源使用的键。 |
| `search_text` | `character varying(255)` | 是 | 为查找资源保存的可搜索文本。 |
| `file_name` | `character varying(255)` | 否 | 上传文件的文件名。 |
| `data` | `bytea` | 是 | 平台保存的原始资源文件字节。 |
| `etag` | `character varying` | 是 | 资源内容的版本标识，可用于缓存校验。 |
| `descriptor` | `character varying` | 是 | 描述资源元数据的序列化内容，格式随资源类别而变化。 |
| `preview` | `bytea` | 是 | 供界面快速展示的二进制预览内容。 |
| `is_public` | `boolean` | 是 | 是否允许通过公开资源入口访问。 |
| `public_resource_key` | `character varying(32)` | 是 | 建立公开资源访问链接所用的标识。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |

- `PRIMARY KEY (id)`
- `UNIQUE (public_resource_key)`
- `UNIQUE (tenant_id, resource_type, resource_key)`
- 索引 `CREATE INDEX idx_resource_etag ON public.resource USING btree (tenant_id, etag)`
- 索引 `CREATE INDEX idx_resource_type_public_resource_key ON public.resource USING btree (resource_type, public_resource_key)`

</details>

<details><summary><code>rpc</code> · 持久化设备 RPC 请求 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 持久化设备 RPC 请求的 UUID。 |
| `created_time` | `bigint` | 否 | 持久化设备 RPC 请求的创建时间，Unix 毫秒。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `device_id` | `uuid` | 否 | 关联的设备 UUID，对应 device.id。 |
| `expiration_time` | `bigint` | 否 | 到期时刻，Unix 毫秒。 |
| `request` | `character varying(10000000)` | 否 | 发给设备的远程调用内容，如方法名和参数。 |
| `response` | `character varying(10000000)` | 是 | 设备或调用处理流程返回的响应内容。 |
| `additional_info` | `character varying(10000000)` | 是 | 持久化设备 RPC 请求的扩展信息，具体内容由对应功能写入。 |
| `status` | `character varying(255)` | 否 | 此持久化 RPC 的处理状态，用于跟踪排队、投递、应答或超时。 |

- `PRIMARY KEY (id)`
- 索引 `CREATE INDEX idx_rpc_tenant_id_device_id ON public.rpc USING btree (tenant_id, device_id)`

</details>

<details><summary><code>rule_chain</code> · 规则链 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 规则链的 UUID。 |
| `created_time` | `bigint` | 否 | 规则链的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 规则链的扩展信息，具体内容由对应功能写入。 |
| `configuration` | `character varying(10000000)` | 是 | 此规则链保存的配置内容。节点及其实现参数另见 rule_node。 |
| `name` | `character varying(255)` | 是 | 规则链的名称。 |
| `type` | `character varying(255)` | 是 | 规则链的运行类别，例如服务端 CORE 或边缘端 EDGE。 |
| `first_rule_node_id` | `uuid` | 是 | 规则链中首先接收消息的节点 UUID，对应 rule_node.id。 |
| `root` | `boolean` | 是 | 是否作为相应作用域的根规则链接收入口消息。 |
| `debug_mode` | `boolean` | 是 | 此规则链的调试模式开关。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 规则链的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`

</details>

<details><summary><code>rule_chain_debug_event</code> · 规则链调试事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 规则链调试事件的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 此事件的时间戳，Unix 毫秒。 |
| `entity_id` | `uuid` | 否 | 规则链调试事件关联的实体 UUID。 |
| `service_id` | `character varying` | 否 | 写入该记录的 ThingsBoard 服务实例标识。 |
| `e_message` | `character varying` | 是 | 规则链在此次调试事件中写入的消息文本。 |
| `e_error` | `character varying` | 是 | 事件记录的异常或错误详情。 |

分区键：`RANGE (ts)`。

- 索引 `CREATE INDEX idx_rule_chain_debug_event_main ON ONLY public.rule_chain_debug_event USING btree (tenant_id, entity_id, ts DESC NULLS LAST)`

</details>

<details><summary><code>rule_node</code> · 规则节点 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 规则节点的 UUID。 |
| `created_time` | `bigint` | 否 | 规则节点的创建时间，Unix 毫秒。 |
| `rule_chain_id` | `uuid` | 是 | 此节点所属的规则链 UUID，对应 rule_chain.id。 |
| `additional_info` | `character varying` | 是 | 规则节点的扩展信息，具体内容由对应功能写入。 |
| `configuration_version` | `integer` | 是 | 配置格式的版本号，供对应组件按正确格式解析或迁移配置。 |
| `configuration` | `character varying(10000000)` | 是 | 此节点的执行参数，按节点实现及 configuration_version 解析。 |
| `type` | `character varying(255)` | 是 | 加载此规则节点实现所使用的类型标识，通常为 Java 类名。 |
| `name` | `character varying(255)` | 是 | 规则节点的名称。 |
| `debug_settings` | `character varying(1024)` | 是 | 此对象的调试记录设置，用于控制运行时采集的调试信息。 |
| `singleton_mode` | `boolean` | 是 | 此规则节点是否启用单实例执行模式。 |
| `queue_name` | `character varying(255)` | 是 | 此记录对应的规则引擎队列名称。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |

- `PRIMARY KEY (id)`
- 索引 `CREATE INDEX idx_rule_node_external_id ON public.rule_node USING btree (rule_chain_id, external_id)`
- 索引 `CREATE INDEX idx_rule_node_type_id_configuration_version ON public.rule_node USING btree (type, id, configuration_version)`

</details>

<details><summary><code>rule_node_debug_event</code> · 规则节点调试事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 规则节点调试事件的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 此事件的时间戳，Unix 毫秒。 |
| `entity_id` | `uuid` | 否 | 规则节点调试事件关联的实体 UUID。 |
| `service_id` | `character varying` | 是 | 写入该记录的 ThingsBoard 服务实例标识。 |
| `e_type` | `character varying` | 是 | 本次事件记录的操作或阶段类型。 |
| `e_entity_id` | `uuid` | 是 | 调试消息关联的实体 UUID，与 e_entity_type 配对。 |
| `e_entity_type` | `character varying` | 是 | 调试消息关联的实体类别。 |
| `e_msg_id` | `uuid` | 是 | 被跟踪的规则引擎消息 UUID。 |
| `e_msg_type` | `character varying` | 是 | 被跟踪的消息类型，如遥测上报或属性更新。 |
| `e_data_type` | `character varying` | 是 | 调试消息正文的编码或数据类别。 |
| `e_relation_type` | `character varying` | 是 | 消息流经规则节点时所记录的连接类型，如 Success 或 Failure。 |
| `e_data` | `character varying` | 是 | 调试消息的正文。 |
| `e_metadata` | `character varying` | 是 | 随调试消息传递的元数据键值集合。 |
| `e_error` | `character varying` | 是 | 事件记录的异常或错误详情。 |

分区键：`RANGE (ts)`。

- 索引 `CREATE INDEX idx_rule_node_debug_event_main ON ONLY public.rule_node_debug_event USING btree (tenant_id, entity_id, ts DESC NULLS LAST)`

</details>

<details><summary><code>rule_node_state</code> · 规则节点的实体状态 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 规则节点的实体状态的 UUID。 |
| `created_time` | `bigint` | 否 | 规则节点的实体状态的创建时间，Unix 毫秒。 |
| `rule_node_id` | `uuid` | 否 | 保存此状态的规则节点 UUID，对应 rule_node.id。 |
| `entity_type` | `character varying(32)` | 否 | 与 entity_id 配对的实体类别，用来确定从哪类对象中查找 UUID。 |
| `entity_id` | `uuid` | 否 | 规则节点的实体状态关联的实体 UUID。 |
| `state_data` | `character varying(16384)` | 否 | 节点针对指定实体保存的运行状态，内容随节点实现而变化。 |

- `FOREIGN KEY (rule_node_id) REFERENCES rule_node(id) ON DELETE CASCADE`
- `PRIMARY KEY (id)`
- `UNIQUE (rule_node_id, entity_id)`

</details>

<details><summary><code>stats_event</code> · 统计事件 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 统计事件的 UUID。 |
| `tenant_id` | `uuid` | 否 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `ts` | `bigint` | 否 | 此事件的时间戳，Unix 毫秒。 |
| `entity_id` | `uuid` | 否 | 统计事件关联的实体 UUID。 |
| `service_id` | `character varying` | 否 | 写入该记录的 ThingsBoard 服务实例标识。 |
| `e_messages_processed` | `bigint` | 否 | 此次统计中已处理的消息数。 |
| `e_errors_occurred` | `bigint` | 否 | 此次统计中发生的错误数。 |

分区键：`RANGE (ts)`。

- 索引 `CREATE INDEX idx_stats_event_main ON ONLY public.stats_event USING btree (tenant_id, entity_id, ts DESC NULLS LAST)`

</details>

<details><summary><code>tb_schema_settings</code> · 数据库结构版本 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `schema_version` | `bigint` | 否 | 当前数据库结构的迁移版本标记。 |
| `product` | `character varying(2)` | 否 | 数据库对应的 ThingsBoard 产品标记，现场为 CE（社区版）。 |

- `PRIMARY KEY (schema_version)`

</details>

<details><summary><code>tb_user</code> · 用户 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 用户的 UUID。 |
| `created_time` | `bigint` | 否 | 用户的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 用户的扩展信息，具体内容由对应功能写入。 |
| `authority` | `character varying(255)` | 是 | 用户的平台权限角色，例如 TENANT_ADMIN 或 CUSTOMER_USER。 |
| `customer_id` | `uuid` | 是 | 此记录关联的客户 UUID，对应 customer.id，用于识别客户归属。 |
| `email` | `character varying(255)` | 是 | 用户在 ThingsBoard 本地登录使用的电子邮箱。 |
| `first_name` | `character varying(255)` | 是 | 用户的名。 |
| `last_name` | `character varying(255)` | 是 | 用户的姓。 |
| `phone` | `character varying(255)` | 是 | 用户的联系电话。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `version` | `bigint` | 是 | 用户的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (email)`

</details>

<details><summary><code>tenant</code> · 租户 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 租户的 UUID。 |
| `created_time` | `bigint` | 否 | 租户的创建时间，Unix 毫秒。 |
| `additional_info` | `character varying` | 是 | 租户的扩展信息，具体内容由对应功能写入。 |
| `tenant_profile_id` | `uuid` | 否 | 此租户采用的配置档案 UUID，对应 tenant_profile.id。 |
| `address` | `character varying` | 是 | 通信地址第一行。 |
| `address2` | `character varying` | 是 | 通信地址第二行，用于补充楼层、房号等。 |
| `city` | `character varying(255)` | 是 | 地址所在城市。 |
| `country` | `character varying(255)` | 是 | 地址所在国家或地区。 |
| `email` | `character varying(255)` | 是 | 租户的联系邮箱。 |
| `phone` | `character varying(255)` | 是 | 租户的联系电话。 |
| `region` | `character varying(255)` | 是 | 租户的地理区域，例如“北美”。 |
| `state` | `character varying(255)` | 是 | 地址所在州、省或行政区。 |
| `title` | `character varying(255)` | 是 | 租户的显示标题。 |
| `zip` | `character varying(255)` | 是 | 通信地址的邮政编码。 |
| `version` | `bigint` | 是 | 租户的持久化修订号，用于区分更新前后的记录。 |

- `FOREIGN KEY (tenant_profile_id) REFERENCES tenant_profile(id)`
- `PRIMARY KEY (id)`

</details>

<details><summary><code>tenant_profile</code> · 租户配置档案 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 租户配置档案的 UUID。 |
| `created_time` | `bigint` | 否 | 租户配置档案的创建时间，Unix 毫秒。 |
| `name` | `character varying(255)` | 是 | 租户配置档案的名称。 |
| `profile_data` | `jsonb` | 是 | 应用于所属租户的功能、配额和各服务限制等配置。 |
| `description` | `character varying` | 是 | 租户配置档案的用途说明，供管理界面展示。 |
| `is_default` | `boolean` | 是 | 是否作为新建对应实体时使用的默认配置档案。 |
| `isolated_tb_core` | `boolean` | 是 | 该档案下的租户是否使用隔离的 ThingsBoard Core 服务。 |
| `isolated_tb_rule_engine` | `boolean` | 是 | 该档案下的租户是否使用隔离的规则引擎服务。 |

- `PRIMARY KEY (id)`
- `UNIQUE (name)`

</details>

<details><summary><code>ts_kv</code> · 历史遥测 · 分区父表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `entity_id` | `uuid` | 否 | 产生这项遥测的实体 UUID，与 key 配对确定一条指标序列。 |
| `key` | `integer` | 否 | 遥测指标名在 key_dictionary.key_id 中的整数编号。 |
| `ts` | `bigint` | 否 | 此条遥测样本的时间，Unix 毫秒。 |
| `bool_v` | `boolean` | 是 | 当该值是布尔值时，实际值存放在此列。 |
| `str_v` | `character varying(10000000)` | 是 | 当该值是字符串时，实际文本存放在此列。 |
| `long_v` | `bigint` | 是 | 当该值是整数时，实际整数存放在此列。 |
| `dbl_v` | `double precision` | 是 | 当该值是浮点数时，实际数值存放在此列。 |
| `json_v` | `json` | 是 | 当该值是 JSON 时，结构化内容存放在此列。 |

分区键：`RANGE (ts)`。

- `PRIMARY KEY (entity_id, key, ts)`

</details>

<details><summary><code>ts_kv_latest</code> · 最新遥测 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `entity_id` | `uuid` | 否 | 产生这项遥测的实体 UUID，与 key 配对确定一条指标序列。 |
| `key` | `integer` | 否 | 遥测指标名在 key_dictionary.key_id 中的整数编号。 |
| `ts` | `bigint` | 否 | 此条遥测样本的时间，Unix 毫秒。 |
| `bool_v` | `boolean` | 是 | 当该值是布尔值时，实际值存放在此列。 |
| `str_v` | `character varying(10000000)` | 是 | 当该值是字符串时，实际文本存放在此列。 |
| `long_v` | `bigint` | 是 | 当该值是整数时，实际整数存放在此列。 |
| `dbl_v` | `double precision` | 是 | 当该值是浮点数时，实际数值存放在此列。 |
| `json_v` | `json` | 是 | 当该值是 JSON 时，结构化内容存放在此列。 |
| `version` | `bigint` | 是 | 最新遥测的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (entity_id, key)`

</details>

<details><summary><code>user_auth_settings</code> · 用户认证设置 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 用户认证设置的 UUID。 |
| `created_time` | `bigint` | 否 | 用户认证设置的创建时间，Unix 毫秒。 |
| `user_id` | `uuid` | 否 | 关联的 ThingsBoard 用户 UUID，对应 tb_user.id。 |
| `two_fa_settings` | `character varying` | 是 | 用户的双因素认证设置，例如已配置的验证方式。 |

- `FOREIGN KEY (user_id) REFERENCES tb_user(id)`
- `PRIMARY KEY (id)`
- `UNIQUE (user_id)`

</details>

<details><summary><code>user_credentials</code> · 用户登录凭据记录 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 用户登录凭据记录的 UUID。 |
| `created_time` | `bigint` | 否 | 用户登录凭据记录的创建时间，Unix 毫秒。 |
| `activate_token` | `character varying(255)` | 是 | 用于完成用户激活流程的令牌。 |
| `activate_token_exp_time` | `bigint` | 是 | 激活令牌的到期时刻，Unix 毫秒。 |
| `enabled` | `boolean` | 是 | 此用户的本地账号凭据是否已启用，影响能否登录。 |
| `password` | `character varying(255)` | 是 | 用于校验 ThingsBoard 本地登录密码的哈希值。 |
| `reset_token` | `character varying(255)` | 是 | 用于重置本地密码的令牌。 |
| `reset_token_exp_time` | `bigint` | 是 | 密码重置令牌的到期时刻，Unix 毫秒。 |
| `user_id` | `uuid` | 是 | 关联的 ThingsBoard 用户 UUID，对应 tb_user.id。 |
| `additional_info` | `character varying` | 是 | 用户登录凭据记录的扩展信息，具体内容由对应功能写入。 |
| `last_login_ts` | `bigint` | 是 | 上次成功登录的时间，Unix 毫秒。 |
| `failed_login_attempts` | `integer` | 是 | 平台为该用户记录的失败登录尝试次数。 |

- `PRIMARY KEY (id)`
- `UNIQUE (user_id)`
- `UNIQUE (activate_token)`
- `UNIQUE (reset_token)`

</details>

<details><summary><code>user_settings</code> · 用户偏好 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `user_id` | `uuid` | 否 | 关联的 ThingsBoard 用户 UUID，对应 tb_user.id。 |
| `type` | `character varying(50)` | 否 | 偏好设置的类别，与 user_id 一起区分同一用户的不同设置。 |
| `settings` | `jsonb` | 是 | 此用户在指定设置类别下保存的偏好内容。 |

- `FOREIGN KEY (user_id) REFERENCES tb_user(id) ON DELETE CASCADE`
- `PRIMARY KEY (user_id, type)`

</details>

<details><summary><code>widget_type</code> · 部件类型 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 部件类型的 UUID。 |
| `created_time` | `bigint` | 否 | 部件类型的创建时间，Unix 毫秒。 |
| `fqn` | `character varying(512)` | 是 | 在系统或租户范围内标识该部件类型的全限定名。 |
| `descriptor` | `character varying(1000000)` | 是 | 部件的序列化定义，包含部件类别、显示模板、控制逻辑及设置描述等。 |
| `name` | `character varying(255)` | 是 | 部件类型的名称。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `image` | `character varying(1000000)` | 是 | 部件类型在界面使用的图片内容或图片引用。 |
| `scada` | `boolean` | 否 | 是否归入 SCADA（监控和数据采集）部件体系。 |
| `deprecated` | `boolean` | 否 | 是否已标记为弃用，供选择部件类型时提示。 |
| `description` | `character varying(1024)` | 是 | 部件类型的用途说明，供管理界面展示。 |
| `tags` | `text[]` | 是 | 供分类或检索此部件类型的标签列表。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 部件类型的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, external_id)`
- `UNIQUE (tenant_id, fqn)`

</details>

<details><summary><code>widget_type_info_view</code> · 含所属部件库的部件类型 · 视图</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 是 | 部件类型的 UUID。 |
| `created_time` | `bigint` | 是 | 部件类型的创建时间，Unix 毫秒。 |
| `fqn` | `character varying(512)` | 是 | 在系统或租户范围内标识该部件类型的全限定名。 |
| `descriptor` | `character varying(1000000)` | 是 | 部件的序列化定义，包含部件类别、显示模板、控制逻辑及设置描述等。 |
| `name` | `character varying(255)` | 是 | 部件类型的名称。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `image` | `character varying(1000000)` | 是 | 部件类型在界面使用的图片内容或图片引用。 |
| `scada` | `boolean` | 是 | 是否归入 SCADA（监控和数据采集）部件体系。 |
| `deprecated` | `boolean` | 是 | 是否已标记为弃用，供选择部件类型时提示。 |
| `description` | `character varying(1024)` | 是 | 部件类型的用途说明，供管理界面展示。 |
| `tags` | `text[]` | 是 | 供分类或检索此部件类型的标签列表。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 部件类型的持久化修订号，用于区分更新前后的记录。 |
| `widget_type` | `text` | 是 | 从部件描述中提取的类型，例如时序或最新值部件。 |
| `bundles` | `json` | 是 | 包含该部件类型的部件库列表，列出各库的 ID 和名称。 |


</details>

<details><summary><code>widgets_bundle</code> · 部件库 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `id` | `uuid` | 否 | 部件库的 UUID。 |
| `created_time` | `bigint` | 否 | 部件库的创建时间，Unix 毫秒。 |
| `alias` | `character varying(255)` | 是 | 引用部件库时使用的别名。 |
| `tenant_id` | `uuid` | 是 | 此记录所属的 ThingsBoard 租户 UUID，对应 tenant.id。 |
| `title` | `character varying(255)` | 是 | 部件库的显示标题。 |
| `image` | `character varying(1000000)` | 是 | 部件库在界面使用的图片内容或图片引用。 |
| `scada` | `boolean` | 否 | 是否归入 SCADA（监控和数据采集）部件体系。 |
| `description` | `character varying(1024)` | 是 | 部件库的用途说明，供管理界面展示。 |
| `widgets_bundle_order` | `integer` | 是 | 此部件库在列表中的显示顺序。 |
| `external_id` | `uuid` | 是 | 跨环境导入、导出或同步时匹配同一对象的外部 UUID。本库内的引用使用 id。 |
| `version` | `bigint` | 是 | 部件库的持久化修订号，用于区分更新前后的记录。 |

- `PRIMARY KEY (id)`
- `UNIQUE (tenant_id, alias)`
- `UNIQUE (tenant_id, external_id)`

</details>

<details><summary><code>widgets_bundle_widget</code> · 部件库成员 · 表</summary>

| 字段 | PostgreSQL 类型 | 可空 | 含义 |
|---|---|---|---|
| `widgets_bundle_id` | `uuid` | 否 | 所属部件库 UUID，对应 widgets_bundle.id。 |
| `widget_type_id` | `uuid` | 否 | 库中收录的部件类型 UUID，对应 widget_type.id。 |
| `widget_type_order` | `integer` | 否 | 此部件类型在所选部件库内的排列顺序。 |

- `FOREIGN KEY (widget_type_id) REFERENCES widget_type(id) ON DELETE CASCADE`
- `FOREIGN KEY (widgets_bundle_id) REFERENCES widgets_bundle(id) ON DELETE CASCADE`
- `PRIMARY KEY (widgets_bundle_id, widget_type_id)`

</details>
