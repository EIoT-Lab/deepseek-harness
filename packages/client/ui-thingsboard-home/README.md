---
description: "ThingsBoard usage overview in the DSH Web shell."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-thingsboard-home

English | [中文](README.zh.md)

## Summary

This package provides the ThingsBoard tenant overview as a native main panel and Sidebar entry. The page follows the legacy Web home with entity and operations summaries, recent dashboards, quota usage, quick links, and 30-day activity charts. The Sidebar footer shows the authenticated ThingsBoard user and offers sign-out. It reads only the authenticated DSH Host proxy, so browser code never receives ThingsBoard credentials or dashboard configuration.

## Use this package

The Web bundle registers this package when `DSH_WEB_AUTH=thingsboard`. Summary and activity data refresh every 60 seconds while visible and retain the last successful data when a later read fails. Management links open the corresponding legacy ThingsBoard-backed Web pages under `/legacy/`.

Start the Web profile with `EIOT_WEB_SHELL=1` to preview the EIoT OS header and collapsible primary navigation. The AI workspace keeps the native Session sidebar, conversation, and trajectories. Open native Settings from the bottom of EIoT navigation on desktop or from the last navigation cell on narrow screens. The Capability center opens the ThingsBoard overview, and the Operations center opens native automation tasks.

The Agent center provides production-line, process, and equipment views of the pilot catalog. Search by name, responsibility, or preset, and filter equipment by type. Each entry opens a detail dialog and can seed an editable draft in the current or most recent native workspace. Preset names describe the design catalog. Runtime preset selection belongs to the workspace.

Digital plant embeds the interactive chem_vis factory. Use the process tree or click equipment in the model to inspect concept assets, and reset the view or switch to a top view from the scene toolbar. The R-01 telemetry card remains a separate pilot data source. See [ThingsBoard configuration](../../integration/thingsboard/README.md) for the model directory.

## Model Experience

In Digital plant, read the most recent 24 hours of R-01 temperature, then select **Analyze in AI workspace** to open an editable Conversation draft containing those samples. The model receives the samples as user input when the user sends the draft. Device setup is covered under [ThingsBoard configuration](../../integration/thingsboard/README.md).

## Known limitations and deferred work

This slice uses REST polling and prioritizes the tenant-administrator home. System-administrator resource cards and the customer device map remain later migration slices; a Host-owned streaming adapter may replace polling without exposing the ThingsBoard token to the browser.
