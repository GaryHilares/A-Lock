-- Migration: 001_create_locks_table
-- Creates the locks table with an atomic uniqueness constraint on resource_id
-- to ensure only one agent holds a lock per resource at any given time.

CREATE TABLE IF NOT EXISTS locks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  lock_token UUID NOT NULL DEFAULT gen_random_uuid(),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT locks_resource_id_unique UNIQUE (resource_id)
);

CREATE INDEX IF NOT EXISTS locks_resource_id_idx ON locks (resource_id);
