CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS ingestion_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS module_risk_snapshot (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_name TEXT NOT NULL,
  bus_factor INTEGER NOT NULL,
  risk_level TEXT NOT NULL,
  measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
