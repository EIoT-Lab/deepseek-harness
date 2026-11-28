---
description: "单用户 DSH Web 实例的 ThingsBoard 身份交接和首页数据读取。"
kind: "package-reference"
---

# @deepseek-ai/dsh-thingsboard

[English](README.md) | 中文

## 概述

本 Host 插件在 `/login` 提供知化登录页，通过 ThingsBoard 验证账号密码，校验 ThingsBoard user id 与配置的 DSH 实例相符，将 access token 和 refresh token 保存到 Host credential provider，并通过短时一次性完成地址签发标准 DSH 浏览器 Cookie。插件同时保留对知化登录服务一次性 grant 的兑换。经过认证的 Fetch 路由只暴露清理后的用户投影和首页用量序列，浏览器代码不会取得 ThingsBoard token。

## 配置

设置 `DSH_WEB_AUTH=thingsboard`，并将 `DSH_INSTANCE_ID` 设为分配给该 Host 的 ThingsBoard 用户 ID。每个账号使用独立的 `DSH_HOME` 和工作目录。在同一台机器上开放终端或安装插件时，应使用独立的操作系统账号或仅挂载该用户目录的容器运行 Host。

`baseUrl` 是 ThingsBoard origin，`ssoExchangeUrl` 是内部 ticket 兑换端点。`ssoExchangeSecretEnv` 是 credential reference 名称，默认为 `SSO_EXCHANGE_SECRET`；密钥值保留在 credential provider 中。`instanceId` 是分配给该 DSH 实例的不可变 ThingsBoard user id，每次登录和每个 grant 都必须与它一致。`requestTimeoutMs` 限制每次 ThingsBoard 登录请求的等待时间，`loginCompletionTtlSeconds` 限制一次性完成地址的有效期。

密码表单只向同源 DSH Host 提交。Host 将凭据发送给 ThingsBoard、读取认证用户并返回一次性完成地址；浏览器不会取得 ThingsBoard token pair。原有 SSO 回调地址仍为 `GET /auth/thingsboard?ticket=…`。两条路径均签发与该 Host 绑定的浏览器 Cookie，并返回 `/`。`/api/thingsboard/session`、`/api/thingsboard/dashboard/overview` 和 `/api/thingsboard/dashboard/usage` 需要生成的 DSH Cookie。总览只返回数值配额字段和最近仪表板的 id、标题及创建时间；活动端点会在 ThingsBoard access token 过期时刷新一次并重试读取。同源 `POST /auth/thingsboard/logout` 会删除 ThingsBoard grant、使 DSH Cookie 失效并把浏览器送回 `/login`。

在 Web 部署环境中将 `EIOT_R01_DEVICE_ID` 设为 ThingsBoard 设备 UUID，将 `EIOT_R01_TEMPERATURE_KEY` 设为摄氏温度数值遥测键。对应的 Host 配置字段为 `r01DeviceId` 和 `r01TemperatureKey`，两者须同时设置。经认证的 `GET /api/thingsboard/eiot/r01/temperature` 使用已登录 ThingsBoard 用户的授权读取最多 24 个小时平均值，时间戳为 Unix 毫秒。该路由使用配置固定的设备和指标。

将 `EIOT_CHEM_VIS_MODELS_DIR` 设置为包含已导出的 `factory.manifest.json` 和 `factory-concept.glb` 的目录。启用 `EIOT_WEB_SHELL=1` 且未覆盖目录时，从仓库根目录启动的 Web profile 会读取 `tmp/chem_vis/web/public/models`。Host 通过认证连接提供这两个固定资源。

## 模型体验

### 浏览器认证与首页数据读取

#### 模型看到什么

无。`/login` 页面完成浏览器认证，首页路由提供数据，但都不注册提示词段、工具、消息或模型适配器。

#### Token 影响

无。ThingsBoard 凭据、用户投影与首页响应都不会进入模型请求。

#### KV Cache 影响

无。本包不会改变模型请求的任何前缀或后缀。

## 已知限制与后续工作

- **每个 Host 一个用户**：一条 credential record 对整个 DSH 实例生效。共享的多用户 Host 需要按 Peer principal 和 credential owner 隔离。
- **首页轮询**：首个迁移卡片使用有界 HTTP 历史读取；后续能力可管理支持断线重连的 ThingsBoard WebSocket 数据流。
