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

-- =========================================================================
-- RBAC: custom roles + permission catalog
--
-- org_role (above) and the free-text project_members.role/project_teams.role
-- columns are NOT replaced here — they stay exactly as they are, unmigrated,
-- and continue to work. This is a purely additive layer alongside them:
-- - `roles` is an org-owned catalog. Every org gets 3 protected `is_system`
--   rows (admin/lead/developer, bridged to the org_role enum via
--   `system_key`) lazily created on first read (RoleService), not by a
--   migration script — same lazy-seed convention as
--   InvitationService.expireStalePending elsewhere in this schema. Orgs can
--   also define custom roles, at org/project/team scope.
-- - `permissions` is a single global, non-org-scoped catalog (RoleService
--   seeds it idempotently on first read too — INSERT ... ON CONFLICT DO
--   NOTHING against a fixed list in code, not a table anyone writes rows
--   into directly).
-- - `role_permissions` binds a role to the permissions it grants.
-- - org_members.role_id / project_members.role_id / project_teams.role_id
--   (added below) are nullable: NULL means "resolve permissions via the
--   legacy org_role enum / this row's free-text role instead" (org_members
--   via roles.system_key; project_members/project_teams have no legacy
--   permission meaning at all, so NULL there simply means "no permissions
--   from this row, only from org role"). Non-NULL means an admin explicitly
--   assigned a role from the catalog. See PermissionsGuard and
--   docs/architecture/access-and-inheritance.md.
-- =========================================================================
CREATE TYPE role_scope AS ENUM ('org', 'project', 'team');

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  scope role_scope NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  -- Only set (and only meaningful) on is_system=true rows: which org_role
  -- enum value this row mirrors, so org_members.role can be resolved to a
  -- roles.id without migrating that column. NULL on every custom role.
  system_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, scope, name)
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  scope role_scope NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

ALTER TABLE org_members ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id);
ALTER TABLE project_members ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id);
ALTER TABLE project_teams ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id);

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

-- Chat conversations over the retrieval/RAG endpoint (apps/api/src/retrieval/).
-- user_id scoping (not just project_id) is deliberate — each project member
-- gets their own independent conversation list, mirroring notifications'
-- per-user scoping combined with tasks' per-project scoping. Enforced in
-- ConversationService (WHERE user_id = $currentUser), not PermissionsGuard,
-- which only checks org/project role, not row-level ownership.
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New conversation',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_by_project_user ON conversations (project_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  synthesized BOOLEAN NOT NULL DEFAULT true,  -- false = NFR-3.2 fallback fired for this turn
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversation_messages_by_conversation ON conversation_messages (conversation_id, created_at);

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
-- 'expired' is a terminal status reached without any user action, purely by
-- the clock — see InvitationService.expireStalePending(), which lazily
-- flips 'pending' rows past expires_at to 'expired' at the top of every
-- service method that reads or writes invitations. Nothing sweeps this on a
-- timer; it just needs to be current before each read/write actually looks
-- at status, which that call achieves without a background job.
CREATE TYPE invitation_scope AS ENUM ('org', 'project');
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'declined', 'revoked', 'expired');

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
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  responded_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS invitations_by_invitee ON invitations (invited_user_id, status);
-- One pending invite per (org, invitee) / (project, invitee) at a time —
-- accepting/declining/revoking/expiring frees the slot for a fresh invite
-- later.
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

-- Real-time delivery: every insert publishes on notifications_channel so
-- NotificationsGateway's dedicated LISTEN connection (apps/api/src/
-- notification/notification-stream.service.ts) can push it to whichever API
-- instance is holding that user's SSE connection, if any. Payload is
-- intentionally tiny (just enough to know whose feed changed) — the client
-- refetches the real row over the existing REST endpoints, so this is a
-- wake-up signal, not the data itself. Trigger-level, not application-level,
-- so no future code path that inserts a notification can forget to publish
-- it. See docs/architecture (real-time notifications design).
CREATE OR REPLACE FUNCTION notify_new_notification() RETURNS TRIGGER AS $$
BEGIN
  PERFORM pg_notify('notifications_channel', json_build_object('userId', NEW.user_id, 'id', NEW.id)::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS notifications_notify_insert ON notifications;
CREATE TRIGGER notifications_notify_insert
  AFTER INSERT ON notifications
  FOR EACH ROW EXECUTE FUNCTION notify_new_notification();

-- =========================================================================
-- Real-time domain events (apps/api/src/notification/domain-events-stream.
-- service.ts) — broadcasts a tiny "this org/project's membership, teams, or
-- roles changed" signal on domain_events_channel so every connected client
-- can refetch whatever they currently have open, not just the acting user's
-- own tab. Unlike notifications_channel above (per-user, filtered
-- server-side by userId), this one is broadcast to every SSE-connected
-- client — the payload carries only a table name and opaque org/project
-- ids, never member names/emails/roles, so the tradeoff is a client
-- learning "org <uuid> changed" for orgs it isn't in, not any actual
-- content; each client already only reacts if it has that org/project's
-- data mounted (see use-realtime-sync.ts's DOMAIN_EVENT_INVALIDATIONS map).
--
-- Scoped to exactly the tables the RBAC/collaboration UI already lets
-- multiple people watch at once — org membership, project membership, team
-- rosters/grants, and the role catalog — mirroring the same boundary
-- permission-catalog.ts already draws ("orgs, projects, teams, invitations
-- — not tasks/files/reports/github"). Org/project rename-type edits aren't
-- covered: those are single-actor settings changes, not shared live views.
--
-- Three functions, not one generic one, split by which columns are
-- actually available on the row: `invitations` has org_id and project_id
-- directly; org_members/teams/roles have org_id directly; project_members/
-- project_teams have neither and need a join through projects. Splitting
-- this way means every column reference is checked against a real,
-- concretely-typed row (invitations) or a column guaranteed to exist on
-- every table the function is attached to (org_id / project_id) — no
-- table-name branching inside one function reaching for a column that
-- might not exist on every attached table.
CREATE OR REPLACE FUNCTION notify_org_scoped_change() RETURNS TRIGGER AS $$
DECLARE
  r RECORD := COALESCE(NEW, OLD);
BEGIN
  PERFORM pg_notify('domain_events_channel', json_build_object(
    'table', TG_TABLE_NAME, 'op', TG_OP, 'orgId', r.org_id
  )::text);
  RETURN r;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION notify_invitation_change() RETURNS TRIGGER AS $$
DECLARE
  r invitations := COALESCE(NEW, OLD);
BEGIN
  PERFORM pg_notify('domain_events_channel', json_build_object(
    'table', 'invitations', 'op', TG_OP, 'orgId', r.org_id, 'projectId', r.project_id
  )::text);
  RETURN r;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION notify_project_scoped_change() RETURNS TRIGGER AS $$
DECLARE
  r RECORD := COALESCE(NEW, OLD);
  resolved_org_id UUID;
BEGIN
  SELECT org_id INTO resolved_org_id FROM projects WHERE id = r.project_id;
  PERFORM pg_notify('domain_events_channel', json_build_object(
    'table', TG_TABLE_NAME, 'op', TG_OP, 'orgId', resolved_org_id, 'projectId', r.project_id
  )::text);
  RETURN r;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS org_members_notify_change ON org_members;
CREATE TRIGGER org_members_notify_change
  AFTER INSERT OR UPDATE OR DELETE ON org_members
  FOR EACH ROW EXECUTE FUNCTION notify_org_scoped_change();

DROP TRIGGER IF EXISTS teams_notify_change ON teams;
CREATE TRIGGER teams_notify_change
  AFTER INSERT OR UPDATE OR DELETE ON teams
  FOR EACH ROW EXECUTE FUNCTION notify_org_scoped_change();

DROP TRIGGER IF EXISTS roles_notify_change ON roles;
CREATE TRIGGER roles_notify_change
  AFTER INSERT OR UPDATE OR DELETE ON roles
  FOR EACH ROW EXECUTE FUNCTION notify_org_scoped_change();

DROP TRIGGER IF EXISTS invitations_notify_change ON invitations;
CREATE TRIGGER invitations_notify_change
  AFTER INSERT OR UPDATE ON invitations
  FOR EACH ROW EXECUTE FUNCTION notify_invitation_change();

DROP TRIGGER IF EXISTS project_members_notify_change ON project_members;
CREATE TRIGGER project_members_notify_change
  AFTER INSERT OR UPDATE OR DELETE ON project_members
  FOR EACH ROW EXECUTE FUNCTION notify_project_scoped_change();

DROP TRIGGER IF EXISTS project_teams_notify_change ON project_teams;
CREATE TRIGGER project_teams_notify_change
  AFTER INSERT OR UPDATE OR DELETE ON project_teams
  FOR EACH ROW EXECUTE FUNCTION notify_project_scoped_change();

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

-- commit_trees.repository_id / embeddings.repo_id are this table's UUID.
-- Resolved from IngestionJob.repositoryId (GitHub's numeric id) via
-- RepositoryResolver.resolveRepositoryId() (apps/worker/src/pipeline/
-- repository-resolver.ts) — a read-only SELECT ... WHERE github_repo_id = $1.
-- The worker never creates a `repositories` row itself; that only happens
-- via the product's own connect-a-repo flow (apps/api GithubService), which
-- has the required project_id. When no row exists yet (repo not connected),
-- the calling processor logs and no-ops.
CREATE TABLE IF NOT EXISTS commit_trees (   -- immutable, commit-scoped snapshot
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  commit_sha TEXT NOT NULL,
  parent_sha TEXT,
  authored_at TIMESTAMPTZ,
  -- From GitHub's push payload head_commit.author for push events (real,
  -- per-commit) or pull_request.user for PR opened/synchronize events (a
  -- best-effort proxy — the PR's opener, not necessarily every commit's
  -- actual author; email is unavailable in that case, left null).
  author_name TEXT,
  author_email TEXT,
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
  edge_type TEXT NOT NULL,            -- 'imports' (file-level), 'uses' (symbol-level), 'calls', 'owns', ...
  label TEXT,                         -- human-readable specifics, e.g. the imported name for a 'uses' edge
  PRIMARY KEY (from_node_id, to_node_id, edge_type)
);

-- FR-5.1 (Chapter 16 Design 1): PR/issue conversation anchored to a code
-- section, not just a file. Only pull_request_review_comment webhooks carry
-- a real path/line anchor (plain issue_comment and pull_request_review have
-- none), so 'review_comment' is the only source populated today — the
-- others are named for forward compatibility, not currently written.
-- embedding_id is a plain column, not a FK, matching tree_nodes.embedding_id
-- above: the id is computed deterministically regardless of whether the
-- embeddings row exists yet (LLM work is currently deferred).
CREATE TABLE IF NOT EXISTS tree_node_discussions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tree_node_id UUID NOT NULL REFERENCES tree_nodes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('pr_comment', 'issue_comment', 'review_comment')),
  external_id TEXT NOT NULL,          -- GitHub comment id — idempotency key on webhook redelivery
  hunk_start_line INTEGER,
  hunk_end_line INTEGER,
  author_name TEXT,
  author_email TEXT,
  embedding_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);
CREATE INDEX IF NOT EXISTS discussions_by_tree_node ON tree_node_discussions (tree_node_id);

-- embedding_id = hash(repo_id + commit_sha + file_path + node_hash + source_type),
-- computed deterministically by computeEmbeddingId() in
-- apps/worker/src/pipeline/embeddings.ts — reprocessing the same entity
-- always yields the same primary key, making this table naturally upsert-safe.
CREATE TABLE IF NOT EXISTS embeddings (
  embedding_id TEXT PRIMARY KEY,
  repo_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,          -- 'code' | 'pr' | 'issue' | 'comment' | 'review' | 'chat'
  metadata JSONB NOT NULL,            -- repo, commit_sha, path, symbol, author
  text TEXT NOT NULL,                 -- the source text the vector was computed from, for retrieval to cite back
  vector VECTOR(1024) NOT NULL        -- voyage-code-3 output dim, see docs/architecture/llm-integration.md §1
);
CREATE INDEX IF NOT EXISTS embeddings_ivfflat ON embeddings USING ivfflat (vector vector_cosine_ops);

-- =========================================================================
-- Slack bot (apps/api: slack module; apps/worker: slack-query processor)
-- =========================================================================

-- One row per Slack workspace (team) install, org-scoped — mirrors
-- github_installations exactly. Unlike GitHub's integration, this DOES store
-- a real secret at rest: outbound chat.postMessage calls need the bot
-- token, so there's nowhere to defer to an env var the way GITHUB_APP_KEY
-- is. Encrypted via packages/shared/src/crypto/encryption.ts (AES-256-GCM,
-- this codebase's first at-rest-secret encryption) — never stored plaintext.
CREATE TABLE IF NOT EXISTS slack_installations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL,
  team_name TEXT,
  bot_user_id TEXT NOT NULL,
  bot_access_token_encrypted TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, team_id)
);

-- Binds one Slack channel to one project, so an @mention/DM arriving in that
-- channel knows which repo's retrieval index to query. Created via the web
-- UI (paste a channel ID) — no slash-command parser needed for this.
CREATE TABLE IF NOT EXISTS slack_channel_projects (
  channel_id TEXT PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slack_installation_id UUID NOT NULL REFERENCES slack_installations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Git-commit-author -> Slack-user, so the bot can @mention a real owner
-- instead of just naming them in text. Populated automatically right after
-- OAuth install completes (SlackService.linkIdentities), by matching Slack
-- workspace members' emails against commit_trees.author_email — NOT joined
-- against this app's own `users` table, since most git contributors never
-- sign into Aether at all. Only catches push-derived identities with a real
-- (non-noreply) email; PR/review-only contributors with no email on record
-- stay unlinked — a named limitation, not a bug, see the Slack bot plan.
CREATE TABLE IF NOT EXISTS slack_identity_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  git_author_email TEXT NOT NULL,
  slack_user_id TEXT NOT NULL,
  slack_user_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, git_author_email)
);

-- =========================================================================
-- Bring-your-own-model (apps/api: llm-config module; packages/shared/src/llm)
-- =========================================================================

-- One active synthesis-provider config per org (UNIQUE(org_id) — an org
-- picks one provider, not a library of saved-but-inactive ones). Absent for
-- an org entirely means "use the operator's env-based default" —
-- RetrievalService.synthesize() treats a missing row as no override, so
-- this table being empty is the same behavior as before this feature
-- existed. api_key_encrypted follows the same at-rest-encryption pattern as
-- slack_installations.bot_access_token_encrypted (packages/shared/src/
-- crypto/encryption.ts); null for providers that don't need one (e.g. an
-- unauthenticated local Ollama). base_url is required for ollama
-- (self-hosted, no fixed endpoint) and null for the 4 hosted SaaS providers.
CREATE TABLE IF NOT EXISTS llm_provider_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('claude', 'gemini', 'openai', 'deepseek', 'ollama')),
  model TEXT,
  api_key_encrypted TEXT,
  base_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id)
);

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
