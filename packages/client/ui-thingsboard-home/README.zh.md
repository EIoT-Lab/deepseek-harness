---
description: "DSH Web 应用壳中的 ThingsBoard 用量总览。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-thingsboard-home

[English](README.md) | 中文

## 概述

本包把 ThingsBoard 租户总览实现为原生主面板和侧栏入口。页面参照旧版 Web 首页，包含实体与运营摘要、最近仪表板、配额使用、快速入口和最近 30 天活动趋势。侧栏底部显示经过认证的 ThingsBoard 用户并提供退出登录。页面只读取经过认证的 DSH Host 代理，因此浏览器代码不会接触 ThingsBoard 凭据或仪表板配置。

## 使用本包

Web bundle 在 `DSH_WEB_AUTH=thingsboard` 时注册本包。摘要与活动数据在页面可见时每 60 秒刷新一次，后续读取失败时保留上次成功的数据。管理入口打开 `/legacy/` 下对应的旧版 ThingsBoard 页面。

以 `EIOT_WEB_SHELL=1` 启动 Web profile，可预览 EIoT OS 顶栏及可折叠的主导航。AI 工作台保留原生会话侧栏、对话及执行轨迹。桌面从 EIoT 导航底部打开原生设置，窄屏从最后一格导航打开。能力中心打开 ThingsBoard 总览，运行中心打开原生自动化任务。

智能体中心按产线、工艺和设备展示试点目录。可按名称、职责或 Preset 搜索，并按设备类型筛选。每个条目均可打开详情，并在当前或最近使用的原生工作区中填入可编辑草稿。目录中的 Preset 名称是设计参考，运行时 Preset 由工作台选择。

数字工厂内嵌可交互的 chem_vis 厂区模型。可通过工序树或点击模型设备查看概念资产详情，也可通过场景工具栏重置视角或切换俯视。R-01 遥测卡仍使用独立的试点数据源。模型目录见 [ThingsBoard 配置](../../integration/thingsboard/README.zh.md)。

## 模型体验

在「数字工厂」读取 R-01 最近 24 小时的温度，再点击「在 AI 工作台分析」，可打开包含这些采样值的可编辑会话草稿。用户发送草稿时，模型会收到这些数据作为用户输入。部署方式见 [ThingsBoard 配置](../../integration/thingsboard/README.zh.md)。

## 已知限制与后续工作

当前切片使用 REST 轮询并优先实现租户管理员首页。系统管理员资源卡与客户设备地图留待后续迁移；后续可使用 Host 管理的流式适配器替换轮询，同时仍不向浏览器暴露 ThingsBoard token。
