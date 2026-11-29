-- EIoT v1 Schema DDL (PostgreSQL 16+)
-- Target database: eiot

CREATE SCHEMA IF NOT EXISTS eiot;

CREATE TABLE IF NOT EXISTS eiot.user_hosts (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL CHECK (tenant_id <> '13814000-1dd2-11b2-8080-808080808080'),
    tb_user_id uuid NOT NULL UNIQUE CHECK (tb_user_id <> '13814000-1dd2-11b2-8080-808080808080'),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS eiot.gateway_sessions (
    id uuid NOT NULL UNIQUE,
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    tenant_id uuid NOT NULL,
    host_id uuid NOT NULL,
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (expires_at > issued_at),
    CHECK (revoked_at IS NULL OR revoked_at >= issued_at),
    FOREIGN KEY (tenant_id, host_id) REFERENCES eiot.user_hosts (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS gateway_sessions_active
    ON eiot.gateway_sessions (tenant_id, host_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS gateway_sessions_expiry
    ON eiot.gateway_sessions (expires_at);

CREATE TABLE IF NOT EXISTS eiot.preset_versions (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL CHECK (tenant_id <> '13814000-1dd2-11b2-8080-808080808080'),
    preset_key text NOT NULL,
    display_name text NOT NULL,
    version_label text NOT NULL,
    runtime_preset_id text NOT NULL,
    definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
    definition_sha256 bytea NOT NULL CHECK (octet_length(definition_sha256) = 32),
    published_by uuid NOT NULL CHECK (published_by <> '13814000-1dd2-11b2-8080-808080808080'),
    published_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, preset_key, version_label),
    UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS eiot.agents (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL CHECK (tenant_id <> '13814000-1dd2-11b2-8080-808080808080'),
    plant_asset_id uuid NOT NULL CHECK (plant_asset_id <> '13814000-1dd2-11b2-8080-808080808080'),
    customer_id uuid CHECK (customer_id IS NULL OR customer_id <> '13814000-1dd2-11b2-8080-808080808080'),
    name text NOT NULL,
    scope_kind text NOT NULL CHECK (scope_kind IN ('line', 'process', 'equipment')),
    responsibility text NOT NULL,
    preset_version_id uuid NOT NULL,
    enabled boolean NOT NULL DEFAULT true,
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_by uuid NOT NULL CHECK (created_by <> '13814000-1dd2-11b2-8080-808080808080'),
    updated_by uuid NOT NULL CHECK (updated_by <> '13814000-1dd2-11b2-8080-808080808080'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (updated_at >= created_at),
    UNIQUE (tenant_id, plant_asset_id, name),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, preset_version_id) REFERENCES eiot.preset_versions (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS agents_plant
    ON eiot.agents (tenant_id, plant_asset_id, scope_kind);

CREATE TABLE IF NOT EXISTS eiot.agent_targets (
    tenant_id uuid NOT NULL,
    agent_id uuid NOT NULL,
    tb_entity_type text NOT NULL CHECK (tb_entity_type IN ('ASSET', 'DEVICE')),
    tb_entity_id uuid NOT NULL CHECK (tb_entity_id <> '13814000-1dd2-11b2-8080-808080808080'),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, agent_id, tb_entity_type, tb_entity_id),
    FOREIGN KEY (tenant_id, agent_id) REFERENCES eiot.agents (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS targets_by_object
    ON eiot.agent_targets (tenant_id, tb_entity_type, tb_entity_id);

CREATE TABLE IF NOT EXISTS eiot.agent_runs (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    host_id uuid NOT NULL,
    agent_id uuid NOT NULL,
    preset_version_id uuid NOT NULL,
    target_type text NOT NULL CHECK (target_type IN ('ASSET', 'DEVICE')),
    target_id uuid NOT NULL CHECK (target_id <> '13814000-1dd2-11b2-8080-808080808080'),
    trigger_kind text NOT NULL CHECK (trigger_kind IN ('manual', 'alarm', 'scheduled', 'continue_chat')),
    request_key uuid NOT NULL,
    status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    failure_code text,
    summary text,
    summary_published_at timestamptz,
    dsh_session_id text,
    dsh_turn_ref text,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    finished_at timestamptz,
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
CREATE INDEX IF NOT EXISTS runs_by_agent
    ON eiot.agent_runs (tenant_id, agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS runs_by_host
    ON eiot.agent_runs (tenant_id, host_id, created_at DESC);
