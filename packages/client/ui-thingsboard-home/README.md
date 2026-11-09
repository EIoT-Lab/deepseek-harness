---
description: "ThingsBoard usage overview in the DSH Web shell."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-thingsboard-home

English | [中文](README.zh.md)

## Summary

This package provides the ThingsBoard tenant overview as a native main panel and Sidebar entry. The page follows the legacy Web home with entity and operations summaries, recent dashboards, quota usage, quick links, and 30-day activity charts. The Sidebar footer shows the authenticated ThingsBoard user and offers sign-out. It reads only the authenticated DSH Host proxy, so browser code never receives ThingsBoard credentials or dashboard configuration.

## Use this package

The shipped Web bundle registers the package automatically. Summary and activity data refresh every 60 seconds while visible and retain the last successful data when a later read fails. Management links open the corresponding legacy ThingsBoard-backed Web pages under `/legacy/`.

## Model Experience

The package changes only browser presentation. It adds no model-visible content and has no token or KV cache effect.

## Known limitations and deferred work

This slice uses REST polling and prioritizes the tenant-administrator home. System-administrator resource cards and the customer device map remain later migration slices; a Host-owned streaming adapter may replace polling without exposing the ThingsBoard token to the browser.
