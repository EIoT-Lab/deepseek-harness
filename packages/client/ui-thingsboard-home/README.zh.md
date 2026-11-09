---
description: "DSH Web 应用壳中的 ThingsBoard 用量总览。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-thingsboard-home

[English](README.md) | 中文

## 概述

本包把 ThingsBoard 租户总览实现为原生主面板和侧栏入口。页面参照旧版 Web 首页，包含实体与运营摘要、最近仪表板、配额使用、快速入口和最近 30 天活动趋势。侧栏底部显示经过认证的 ThingsBoard 用户并提供退出登录。页面只读取经过认证的 DSH Host 代理，因此浏览器代码不会接触 ThingsBoard 凭据或仪表板配置。

## 使用本包

发布的 Web bundle 会自动注册本包。摘要与活动数据在页面可见时每 60 秒刷新一次，后续读取失败时保留上次成功的数据。管理入口打开 `/legacy/` 下对应的旧版 ThingsBoard 页面。

## 模型体验

本包只改变浏览器界面，不增加模型可见内容，也不影响 token 或 KV cache。

## 已知限制与后续工作

当前切片使用 REST 轮询并优先实现租户管理员首页。系统管理员资源卡与客户设备地图留待后续迁移；后续可使用 Host 管理的流式适配器替换轮询，同时仍不向浏览器暴露 ThingsBoard token。
