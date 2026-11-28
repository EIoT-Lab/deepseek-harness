---
kind: upgrade-guide
description: "ThingsBoard Web deployments must bind each Host to one account."
---

# Bind each ThingsBoard Host to one account

English | [中文](guide.zh.md)

## Change

Web starts with native authentication by default. The shared-browser preview used one Host for several ThingsBoard accounts. ThingsBoard authentication now requires a Host assigned to one user ID.

## Migration

1. Preserve the shared deployment's data before switching. Give each user a separate data directory and working directory. Assign ownership of existing data before transferring it to a personal Host.
2. Remove `DSH_THINGSBOARD_SHARED_BROWSER`. For each Host set `DSH_WEB_AUTH=thingsboard`, `DSH_INSTANCE_ID` to its ThingsBoard user ID, `THINGSBOARD_URL` to the ThingsBoard origin, and `DSH_HOME` to its data directory.
3. Start each Host on a separate port. Open its URL in a private window, sign in with the assigned account, and confirm its name in the account menu. Another ThingsBoard account must be refused on that URL.
