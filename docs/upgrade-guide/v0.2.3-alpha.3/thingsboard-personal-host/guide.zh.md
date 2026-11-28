---
kind: upgrade-guide
description: "ThingsBoard Web 部署需要将每个 Host 绑定到一个账号。"
---

# 将每个 ThingsBoard Host 绑定到一个账号

[English](guide.md) | 中文

## 变更

Web 默认使用原生认证。共享浏览器预览曾允许多个 ThingsBoard 账号使用同一个 Host。现在每个启用 ThingsBoard 认证的 Host 都需要绑定一个用户 ID。

## 迁移

1. 切换前保存共享部署的数据。为每个用户分配独立的数据目录和工作目录，核对现有数据的归属后再迁入个人 Host。
2. 移除 `DSH_THINGSBOARD_SHARED_BROWSER`。为每个 Host 设置 `DSH_WEB_AUTH=thingsboard`，将 `DSH_INSTANCE_ID` 设为对应的 ThingsBoard 用户 ID，`THINGSBOARD_URL` 设为 ThingsBoard 服务地址，`DSH_HOME` 设为该用户的数据目录。
3. 在不同端口启动各个 Host。在无痕窗口打开对应网址，使用绑定账号登录，在账号菜单核对用户名。使用另一个 ThingsBoard 账号登录同一网址时应被拒绝。
