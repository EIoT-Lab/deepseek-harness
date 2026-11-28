---
description: "ThingsBoard identity handoff and dashboard reads for a one-user DSH Web instance."
kind: "package-reference"
---

# @deepseek-ai/dsh-thingsboard

English | [中文](README.zh.md)

## Summary

This Host plugin serves the Zhihua sign-in page at `/login`, authenticates its credentials with ThingsBoard, verifies that the ThingsBoard user id matches the configured DSH instance, stores the access and refresh tokens in the Host credential provider, and mints the normal DSH browser cookie through a short-lived one-time completion. It also redeems one-time grants created by the existing Zhihua login service. Authenticated exact Fetch routes expose a sanitized current-user projection and the API usage series used by the first migrated home page card. Browser code never receives a ThingsBoard token.

## Configuration

`DSH_THINGSBOARD_SHARED_BROWSER=1` enables shared-browser sign-in. Password sign-in verifies the account against the configured ThingsBoard origin and uses its user ID. In this mode, `DSH_INSTANCE_ID` is optional. The Host keeps each ThingsBoard grant in its browser Peer's memory. Sign-out, expiry, or restart clears that grant.

The Web profile provisions one personal Workspace per verified user under `$DSH_HOME/thingsboard-workspaces`. Membership in that Workspace controls Session creation, listing, and history access. The shared profile uses the `thingsboard-chat` default preset for text conversations. Host settings, file operations, and attachment downloads require separate access.

In the preview, the configured ticket exchange receives `{ "ticket": "…" }` and returns `accessToken` and `refreshToken` after consuming the ticket. The Host verifies the access token against its configured ThingsBoard origin before issuing a browser cookie.

`baseUrl` names the ThingsBoard origin. `ssoExchangeUrl` names the internal ticket redemption endpoint. `ssoExchangeSecretEnv` names a credential reference, defaulting to `SSO_EXCHANGE_SECRET`; the secret value stays in the credential provider. `instanceId` is the immutable ThingsBoard user id assigned to this DSH instance and every login or redeemed grant must match it. `requestTimeoutMs` bounds each ThingsBoard login request, and `loginCompletionTtlSeconds` bounds the one-time completion URL.

The password form posts only to the same DSH Host. The Host sends the credentials to ThingsBoard, fetches the authenticated user, and returns a one-time completion URL; the browser never receives the ThingsBoard token pair. The existing SSO callback is `GET /auth/thingsboard?ticket=…`. Both paths call Connection's trusted browser-session issuer and return to `/`. `/api/thingsboard/session`, `/api/thingsboard/dashboard/overview`, and `/api/thingsboard/dashboard/usage` require the resulting DSH cookie. The overview returns only numeric quota fields and recent dashboard ids, titles, and creation times; the activity endpoint refreshes an expired ThingsBoard access token once and retries the read. Same-origin `POST /auth/thingsboard/logout` deletes the ThingsBoard grant, expires the DSH cookie, and returns the browser to `/login`.

Set `EIOT_R01_DEVICE_ID` to the ThingsBoard device UUID and `EIOT_R01_TEMPERATURE_KEY` to a numeric Celsius telemetry key in the Web deployment environment. The corresponding Host config fields are `r01DeviceId` and `r01TemperatureKey`; set both together. The authenticated route `GET /api/thingsboard/eiot/r01/temperature` uses the signed-in ThingsBoard user's grant to read up to 24 hourly averages and returns timestamps in Unix milliseconds. It accepts neither device nor key overrides.

Set `EIOT_CHEM_VIS_MODELS_DIR` to a directory containing the exported `factory.manifest.json` and `factory-concept.glb`. With `EIOT_WEB_SHELL=1` and no override, a Web profile started from the checkout root reads `tmp/chem_vis/web/public/models`. The Host serves the two fixed assets through the authenticated connection.

## Model Experience

### Browser authentication and dashboard reads

#### What the model sees

Nothing. The `/login` page authenticates the browser and dashboard routes serve data without registering a prompt section, tool, message, or model adapter.

#### Token effect

None. ThingsBoard credentials, the user projection, and dashboard responses stay outside model requests.

#### KV Cache effect

None. The package does not change any model request prefix or suffix.

## Known Limitations and Deferred Work

- **One user per Host** — one credential record is authoritative for the complete DSH instance; shared multi-user Hosts require per-Peer principals and credential ownership instead.
- **Dashboard polling** — the first migrated card uses bounded HTTP history reads; a later capability may own a reconnect-safe ThingsBoard WebSocket stream.
