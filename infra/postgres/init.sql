CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()

-- =========================================================================
-- Ingestion (webhook intake)
-- =========================================================================

-- Append-only audit log of every normalized webhook event received.
-- Mirrors IngestionJob (packages/shared/src/types.ts) field-for-field.
-- Not used for the idempotency decision itself — see ingestion_idempotency.
CREATE TABLE IF NOT EXISTS ingestion_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  action TEXT,
  delivery_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  github_repository_id BIGINT,        -- GitHub's numeric repo id, NOT repositories.id below
  repository_full_name TEXT,
  installation_id BIGINT,
  entity_id TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ingestion_events_by_delivery ON ingestion_events (delivery_id);

-- Dedicated, small, hot-path table for the atomic claim/complete check.
-- Kept separate from ingestion_events (which carries full JSONB payloads and
-- will grow large) so the per-job lookup on every worker pull stays a tiny
-- indexed read, not a scan over an ever-growing audit log.
--
-- Claim pattern (must be a single statement, not check-then-insert):
--   INSERT INTO ingestion_idempotency (delivery_id, idempotency_key, source, status, claimed_at)
--   VALUES ($1, $2, $3, 'processing', now())
--   ON CONFLICT (delivery_id) DO UPDATE
--     SET status = 'processing', claimed_at = now()
--     WHERE ingestion_idempotency.status <> 'done'
--   RETURNING delivery_id;
-- A returned row means this call owns the attempt; no row means it's already done.
-- Mark status='done' + completed_at=now() only after the job body succeeds.
CREATE TABLE IF NOT EXISTS ingestion_idempotency (
  delivery_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'done', 'failed')),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ingestion_idempotency_by_key ON ingestion_idempotency (idempotency_key);

CREATE TABLE IF NOT EXISTS module_risk_snapshot (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_name TEXT NOT NULL,
  bus_factor INTEGER NOT NULL,
  risk_level TEXT NOT NULL,
  measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- Control plane (apps/api: org, user, project, task, file, report, notification)
-- =========================================================================

CREATE TABLE IF NOT EXISTS orgs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Identity schema owned by Better Auth (apps/api/src/auth/better-auth.instance.ts).
-- Table/column names are snake_case + plural to match the rest of this file —
-- that is NOT Better Auth's default (singular, camelCase: user/session/account/
-- verification) — it's set explicitly via each model's modelName/fields config.
-- advanced.database.generateId is set to false so Postgres generates every id
-- via gen_random_uuid(), matching the UUID foreign keys the rest of this schema
-- (org_members.user_id, projects.owner_id, tasks.assignee_id, notifications.user_id)
-- already expects — Better Auth's own default id generator produces plain
-- strings, not UUIDs, which would otherwise break those foreign keys.
-- handle: short unique human-friendly id (e.g. "sumit-joshi"), distinct from
-- the UUID `id` and from `email` — the one users search each other by.
-- Auto-generated at signup for every provider (OAuth/magic-link/password) by
-- a databaseHooks.user.create.before hook in better-auth.instance.ts, since
-- Better Auth's own username plugin only sets a value when one is already in
-- the signup payload, which never happens for OAuth/magic-link. Nullable at
-- the column level only because it's populated by that hook rather than a
-- NOT NULL default — every row in practice has one.
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT false,
  image TEXT,
  handle TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per linked credential (password, Google, GitHub, ...) per user —
-- replaces the old users.password_hash/google_id/github_id columns, so a user
-- can hold multiple linked providers without a schema change per provider.
CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,           -- provider's own id for this account ("credential" for password)
  provider_id TEXT NOT NULL,          -- 'credential' | 'google' | 'github'
  password TEXT,                      -- only set when provider_id = 'credential'
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at TIMESTAMPTZ,
  refresh_token_expires_at TIMESTAMPTZ,
  scope TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_by_provider ON accounts (provider_id, account_id);

CREATE TABLE IF NOT EXISTS verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,           -- e.g. the email being verified / reset
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Owned by the jwt() plugin (better-auth.instance.ts), not the core Better
-- Auth schema above — stores the signing key pairs behind /api/v1/auth/jwks.
-- Columns are quoted camelCase, NOT this file's usual snake_case: verified
-- empirically that the jwt plugin's queries reference these names literally
-- and ignore the fields-remapping mechanism the other Better Auth tables use.
CREATE TABLE IF NOT EXISTS jwks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "publicKey" TEXT NOT NULL,
  "privateKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "expiresAt" TIMESTAMPTZ
);

CREATE TYPE org_role AS ENUM ('admin', 'lead', 'developer');

CREATE TABLE IF NOT EXISTS org_members (
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role org_role NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

-- Named grouping of org members (e.g. "Backend", "Design") — org-scoped, not
-- a permission concept on its own. Permission comes from project_teams below
-- (granting a team a role on a specific project) or from org_members (org
-- role); a team just organizes people.
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, name)
);

-- A team member must already be an org_member of the team's org — enforced
-- in TeamService, not a DB constraint, same pattern as project_members
-- below. No per-member role: a team's project-facing role comes from
-- project_teams, uniform across every member of that team.
CREATE TABLE IF NOT EXISTS team_members (
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  owner_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Project-level team membership, distinct from org_members above: a user
-- must already be an org_member of a project's org before being added here
-- (enforced in ProjectService, not a DB constraint — cross-table checks
-- aren't expressible as a simple FK). Role is free text, not the org_role
-- enum: project roles are user-defined labels (e.g. "Reviewer", "QA lead"),
-- not a fixed permission set like org membership.
CREATE TABLE IF NOT EXISTS project_members (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (char_length(role) BETWEEN 1 AND 64),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

-- Grants an entire team one role on a project — every current team_members
-- row for team_id inherits it. Deliberately a live grant, not a copy: who
-- has access via a team is computed by joining team_members at read time
-- (ProjectService), so it stays correct as the team's roster changes rather
-- than drifting out of sync with a materialized snapshot. A project's
-- "who has access" view is always project_members (direct/individual, see
-- above) UNION this, shown as two separate lists — never silently
-- flattened — so it's always clear whether access came from an individual
-- invite or a team grant.
CREATE TABLE IF NOT EXISTS project_teams (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (char_length(role) BETWEEN 1 AND 64),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, team_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  assignee_id UUID REFERENCES users(id),
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  object_key TEXT NOT NULL,           -- pointer into object storage, not raw bytes
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                 -- e.g. 'bus_factor', 'debt_heatmap', 'project_summary'
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  object_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One generic invitation flow for both scopes, not two: "join this org" and
-- "join this project directly" (including someone who isn't an org member
-- at all) share the same create/accept/decline machinery — see
-- InvitationService. role is org_role text for scope='org', free text for
-- scope='project' (validated in DTOs, same split as org_members.role vs
-- project_members.role above — a CHECK can't express "valid enum, but only
-- when scope=org" cleanly, so it's app-layer validated like everything else
-- in this schema that already does that).
CREATE TYPE invitation_scope AS ENUM ('org', 'project');
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'declined', 'revoked');

CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope invitation_scope NOT NULL,
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE, -- set iff scope = 'project'
  invited_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  status invitation_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS invitations_by_invitee ON invitations (invited_user_id, status);
-- One pending invite per (org, invitee) / (project, invitee) at a time —
-- accepting/declining/revoking frees the slot for a fresh invite later.
CREATE UNIQUE INDEX IF NOT EXISTS invitations_unique_pending_org
  ON invitations (org_id, invited_user_id) WHERE scope = 'org' AND status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS invitations_unique_pending_project
  ON invitations (project_id, invited_user_id) WHERE scope = 'project' AND status = 'pending';

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- 'invitation' rows carry invitation_id and are rendered with Accept/
  -- Decline in the inbox; 'info' rows (the only kind before this feature)
  -- are plain FYI, no action attached.
  type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'invitation')),
  invitation_id UUID REFERENCES invitations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================================
-- GitHub / repository graph (apps/worker: GraphStore, EmbeddingPipeline)
-- No raw code is ever stored, per the storage rule in the GitHub Integration doc.
-- =========================================================================

-- One row per GitHub App installation (an install on a GitHub user/org
-- account, which can grant access to many repos — distinct from
-- `repositories` below, which is one row per repo actually attached to one
-- of our projects). org_id is nullable because the installation webhook can
-- arrive before the browser-side setup-callback redirect that supplies it
-- (webhooks are often faster) — GithubService backfills it when the setup
-- callback runs. available_repos is a cache populated from the
-- `installation`/`installation_repositories` webhook payloads themselves
-- (no live GitHub API calls in this pass — see github-integration.md).
CREATE TABLE IF NOT EXISTS github_installations (
  installation_id BIGINT PRIMARY KEY,
  org_id UUID REFERENCES orgs(id) ON DELETE SET NULL,
  account_login TEXT,
  account_type TEXT,
  available_repos JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS repositories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  github_repo_id BIGINT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  installation_id BIGINT NOT NULL,
  state TEXT NOT NULL DEFAULT 'connected'
    CHECK (state IN ('connected', 'indexing', 'indexed', 'live_webhook', 'disabled', 'error')),
  head_sha TEXT,                      -- mutable pointer, default branch
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- commit_trees.repository_id / embeddings.repo_id are this table's UUID, but
-- IngestionJob only carries GitHub's repositoryFullName / numeric repositoryId.
-- GraphStore/EmbeddingPipeline will need to resolve (or upsert-on-first-sight)
-- a `repositories` row by github_repo_id before writing graph/embedding rows —
-- that resolution step doesn't exist yet in apps/worker/src/pipeline/*.
CREATE TABLE IF NOT EXISTS commit_trees (   -- immutable, commit-scoped snapshot
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  commit_sha TEXT NOT NULL,
  parent_sha TEXT,
  authored_at TIMESTAMPTZ,
  UNIQUE (repository_id, commit_sha)
);

CREATE TABLE IF NOT EXISTS tree_nodes (      -- file / symbol / dependency, commit-scoped
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commit_tree_id UUID NOT NULL REFERENCES commit_trees(id) ON DELETE CASCADE,
  node_type TEXT NOT NULL CHECK (node_type IN ('file', 'symbol', 'dependency')),
  path TEXT,
  symbol_name TEXT,
  node_hash TEXT NOT NULL,            -- dedup key
  embedding_id TEXT,                  -- deterministic id, see embeddings table
  metrics JSONB
);
CREATE INDEX IF NOT EXISTS entities_by_hash ON tree_nodes (node_hash);

CREATE TABLE IF NOT EXISTS dependency_edges (
  from_node_id UUID NOT NULL REFERENCES tree_nodes(id) ON DELETE CASCADE,
  to_node_id UUID NOT NULL REFERENCES tree_nodes(id) ON DELETE CASCADE,
  edge_type TEXT NOT NULL,            -- 'imports', 'calls', 'owns', ...
  PRIMARY KEY (from_node_id, to_node_id, edge_type)
);

-- embedding_id = hash(repo_id + commit_sha + file_path + node_hash + source_type),
-- computed deterministically by computeEmbeddingId() in
-- apps/worker/src/pipeline/embeddings.ts — reprocessing the same entity
-- always yields the same primary key, making this table naturally upsert-safe.
CREATE TABLE IF NOT EXISTS embeddings (
  embedding_id TEXT PRIMARY KEY,
  repo_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,          -- 'code' | 'pr' | 'issue' | 'comment' | 'review' | 'chat'
  metadata JSONB NOT NULL,            -- repo, commit_sha, path, symbol, author
  vector VECTOR(1024) NOT NULL        -- voyage-code-3 output dim, see docs/architecture/llm-integration.md §1
);
CREATE INDEX IF NOT EXISTS embeddings_ivfflat ON embeddings USING ivfflat (vector vector_cosine_ops);

-- =========================================================================
-- Billing (apps/api: payment module, Razorpay)
-- =========================================================================

CREATE TABLE IF NOT EXISTS subscriptions (
  org_id UUID PRIMARY KEY REFERENCES orgs(id) ON DELETE CASCADE,
  razorpay_customer_id TEXT,
  status TEXT NOT NULL DEFAULT 'inactive'
    CHECK (status IN ('inactive', 'active', 'past_due', 'cancelled')),
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  razorpay_order_id TEXT NOT NULL,
  razorpay_payment_id TEXT,
  amount_paise BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
