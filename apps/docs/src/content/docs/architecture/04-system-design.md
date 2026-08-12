---
title: 'Chapter 4: System Design'
description: End-to-end system design for Aether — context, containers, data model, and request flows, reconciled against the current boilerplate.
slug: architecture/system-design
---

:::note[Chapter 4 · Part II — Architecture]
**What you'll learn:** the whole platform end to end — containers, data model, and request flows — the map that every later chapter in Part II zooms into one piece of. **Builds on:** [Chapter 1](/orientation/what-aether-is/)'s requirements and [Chapter 3](/orientation/repository-map/)'s repo layout. Long chapter — it's the architectural spine the rest of the course hangs off.
:::

This document walks the Aether platform end to end: who uses it, how the containers fit together, what the data model looks like, and how a request or webhook actually flows through the system. It's written against two sources of truth — the product docs ([Software Requirements](/orientation/what-aether-is/), [GitHub Integration](/architecture/github-integration/), [Repository Structure](/orientation/repository-map/), [Final Project Report](/appendix/final-report/)) and the actual code in `apps/api` (see [`apps/api/STRUCTURE.md`](https://github.com/SumitJoshiGIT/Final-Year-Major-Project/blob/main/apps/api/STRUCTURE.md)) — which used to disagree in a few places. **Step 0** records what was decided so the rest of the document, and the rest of the docs set, can build on one consistent picture instead of hedging.

## Step 0 — Platform decisions

These were open divergences between the docs and the boilerplate as of the first draft of this design; all four are now ratified and reflected across the docs set (`README.md`, [Repository Structure](/orientation/repository-map/), [GitHub Integration](/architecture/github-integration/)) and, where applicable, the code:

| Decision | Ratified choice | Rationale |
| --- | --- | --- |
| API framework | **NestJS** (`@nestjs/platform-express`), not Fastify | It's the larger, already-structured codebase (`apps/api/STRUCTURE.md`); §3 adds webhook ingress and retrieval as modules *inside* it rather than standing up a second HTTP service. Docs updated: `README.md`, [Repository Structure](/orientation/repository-map/#appsapi). |
| API scope | `apps/api` is the **control plane** (auth, users, orgs, projects, tasks, files, reports, notifications, payments) **and** the webhook/retrieval surface | "Projects" is the object that owns a connected GitHub repository; §3/§6/§8/§9 add the webhook, integrations, and retrieval modules the control plane is currently missing. This is still a build-out gap, not a docs disagreement — tracked in §16. |
| Billing provider | **Razorpay**, not Stripe | It's what `openapi.yaml`/`src/payment/` already implement. The billing-gate *logic* from [GitHub Integration](/architecture/github-integration/#billing-gates-startup-profile) — block `live_webhook`, index start, admin reindex on entitlement — is provider-agnostic and is now written against Razorpay events/endpoints in both that doc and §11 here. |
| RBAC roles | **`admin \| lead \| developer`** | Matches NFR-2.1 and the MVP roles already used in [GitHub Integration](/architecture/github-integration/#mvp-ui-surfaces): Admin (configure + retry), Lead (inspect + limited reprocess), Developer (read-only). The old `UserRole = 'admin' \| 'user' \| 'reviewer'` in `src/user/interfaces/user.interface.ts` and the matching `openapi.yaml` enum have been renamed to match — `reviewer` didn't map to anything in the requirements and `user` was directionless. **This enum is still the floor of the RBAC model as built** — see the note at the top of §7 for what got added on top of it since this table was written. |

Multi-tenancy (NFR-2.2, strict isolation via RLS) was never a docs disagreement — the requirements always called for it — it's simply not built yet: `src/org/` scaffolds Org/OrgMember CRUD, but no other resource carries an `org_id`, `openapi.yaml` doesn't expose `/orgs`, and no RLS policies exist. §4–§5 give it a concrete schema and enforcement mechanism; §16 tracks it as build-out work, same as API scope above.

With that settled, the rest of the document designs the full platform, noting where each piece lands in the current repo.

## Step 1 — System context

```mermaid
flowchart TB
  DIR[Director / CTO]
  LEAD[Tech lead / senior engineer]
  DEV[Junior engineer]
  ADMIN[Org Admin]

  subgraph EXT [External systems]
    GH[GitHub / GitLab]
    CHAT[Slack / Discord]
    PAY[Razorpay]
  end

  subgraph SYS [Aether]
    WEB[Next.js Dashboard]
    API[Control-plane + Webhook API]
    WRK[Ingestion Workers]
    BOT[Slack / Discord Bot]
  end

  DIR --> WEB
  LEAD --> WEB
  DEV --> BOT
  ADMIN --> WEB

  GH -->|webhooks| API
  CHAT -->|events| API
  WEB --> API
  BOT --> API
  API --> WRK
  API -->|checkout / webhook| PAY
```

Four actor types (from [requirements.md](/orientation/what-aether-is/) and the MVP roles list in [github-integration.md](/architecture/github-integration/)): **Admin** (configure repos, manage billing, retry failed jobs), **Lead** (inspect, limited reprocess), **Developer** (read-only dashboard + bot), and the reporting audience (**Director/CTO**) who mostly consumes dashboards and generated reports.

## Step 2 — Container view

```mermaid
flowchart TB
  subgraph client [Clients]
    WEB[apps/web — Next.js Dashboard]
    BOT[Slack/Discord Bot]
  end

  subgraph platform [Aether platform]
    API[apps/api — NestJS<br/>control plane + webhook ingress + retrieval]
    Q[(Redis + BullMQ<br/>ingestion-events queue)]
    WRK[apps/worker — BullMQ processors]
    PG[(Postgres + pgvector<br/>graph, tenant data, embeddings)]
    OBJ[(Object storage<br/>raw payloads, uploaded files, report exports)]
  end

  subgraph ext [External]
    GH[GitHub]
    CHAT[Slack / Discord]
    RZP[Razorpay]
  end

  WEB -->|REST, bearer JWT| API
  BOT -->|REST, bearer JWT| API
  GH -->|signed webhooks| API
  CHAT -->|events| API
  API -->|checkout / verify| RZP
  RZP -->|webhook| API

  API -->|enqueue normalized job| Q
  Q --> WRK
  WRK -->|deterministic writes, 1 tx| PG
  WRK -->|large payloads / files| OBJ
  API -->|CRUD + hybrid query| PG
  API -->|upload / read| OBJ
  API -->|graph read| PG
```

| Container | Repo path | Responsibility |
| --- | --- | --- |
| Dashboard | `apps/web` | Next.js App Router UI: ownership graph, debt heatmap, blast radius, docs review queue, billing, org/repo settings |
| Control-plane + webhook API | `apps/api` | Everything in `openapi.yaml` (auth, users, projects, tasks, files, reports, notifications, payments) **plus** new webhook ingress and retrieval endpoints (§6, §8, §9) |
| Ingestion workers | `apps/worker` | Consumes the `ingestion-events` BullMQ queue; deterministic GitHub/Slack processing (`processors/github.ts`, `processors/slack.ts`) |
| Queue | Redis (`docker-compose.yml`) | Backpressure between webhook ingress and workers (`packages/shared/src/queues.ts`) |
| Store | Postgres + pgvector (`infra/postgres/init.sql`) | System of record: tenant/control-plane tables, code graph, embeddings |
| Object storage | Not yet in `docker-compose.yml` | Raw webhook payloads (`payload_ref`), file uploads, generated report exports — kept out of Postgres per the GitHub Integration storage rule |
| Shared types | `packages/shared` | `IngestionJob`, `QUEUE_NAMES`, dashboard risk types shared by api/worker/web |

## Step 3 — Module map inside `apps/api`

Building on `STRUCTURE.md`, the control plane keeps its existing modules and gains two more:

```mermaid
flowchart LR
  subgraph existing [Existing modules]
    AUTH[auth]
    USER[user]
    ORG[org]
    PROJECT[project]
    TASK[task]
    FILE[file]
    REPORT[report]
    NOTIF[notification]
    PAY[payment]
  end
  subgraph new [New modules — this design]
    WEBHOOK[webhook]
    INTEG[integrations/github]
    RETRIEVE[retrieval]
  end

  AUTH --> USER
  ORG --> PROJECT
  PROJECT --> TASK
  PROJECT --> FILE
  PROJECT --> REPORT
  INTEG --> PROJECT
  WEBHOOK --> INTEG
  RETRIEVE --> PROJECT
  PAY --> ORG
```

- **`webhook/`** — public routes, no `JwtAuthGuard`: `POST /webhooks/github`, `POST /webhooks/slack`. Verifies signatures, normalizes, enqueues (§8).
- **`integrations/github/`** — bearer-protected: install-URL redirect, installation/repo selection callbacks, repo state (`connected → indexing → indexed → live_webhook`). Backs the "Configure Repositories" UX from [github-integration.md](/architecture/github-integration/#repository-onboarding).
- **`retrieval/`** — bearer-protected: hybrid graph + vector query endpoints the dashboard and bot call (§9).

## Step 4 — Domain & tenancy model

```mermaid
erDiagram
  ORG ||--o{ ORG_MEMBER : has
  USER ||--o{ ORG_MEMBER : "belongs via"
  ORG ||--o{ PROJECT : owns
  PROJECT ||--o{ TASK : has
  PROJECT ||--o{ FILE : has
  PROJECT ||--o{ REPORT : has
  PROJECT ||--o| REPOSITORY : "linked to"
  REPOSITORY ||--o{ COMMIT_TREE : has
  COMMIT_TREE ||--o{ TREE_NODE : contains
  TREE_NODE ||--o| EMBEDDING : references
  ORG ||--o{ NOTIFICATION : scopes
  ORG ||--o| SUBSCRIPTION : bills
```

Every tenant-scoped table carries `org_id`. `User` is **global** (one account can belong to many orgs via `OrgMember`), matching `GET/PATCH /users/me` and `GET /users` in `openapi.yaml` staying org-agnostic while `OrgMember.role` is per-tenant.

**Role semantics** (post-rename, see Step 0): `admin` manages org/billing/repo config and can retry failed ingestion; `lead` can inspect graph state and trigger limited reprocessing; `developer` is read-only on graph/dashboard/bot. `JwtAuthGuard` authenticates; a new `OrgRolesGuard` (checks `OrgMember.role` for the `orgId` in the route/body) authorizes — see §7 for that guard as originally designed, and its callout for what actually shipped in its place.

## Step 5 — Data model (Postgres + pgvector)

Two tables already exist in `infra/postgres/init.sql` (`ingestion_events`, `module_risk_snapshot`). This design keeps them and adds the control-plane and graph tables around them, all under one Postgres instance per the GitHub Integration doc's "prefer one transaction" rule.

### Control plane

```sql
CREATE TABLE orgs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,               -- null for OAuth-only accounts
  google_id TEXT UNIQUE,
  github_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TYPE org_role AS ENUM ('admin', 'lead', 'developer');

CREATE TABLE org_members (
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role org_role NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  owner_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')),
  assignee_id UUID REFERENCES users(id),
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  object_key TEXT NOT NULL,          -- pointer into object storage, not raw bytes
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                -- e.g. 'bus_factor', 'debt_heatmap', 'project_summary'
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','failed')),
  object_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### GitHub / repository graph (no raw code, per the storage rule)

```sql
CREATE TABLE repositories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  github_repo_id BIGINT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  installation_id BIGINT NOT NULL,
  state TEXT NOT NULL DEFAULT 'connected'
    CHECK (state IN ('connected','indexing','indexed','live_webhook','disabled','error')),
  head_sha TEXT,                     -- mutable pointer, default branch
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE commit_trees (           -- immutable, commit-scoped snapshot
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  commit_sha TEXT NOT NULL,
  parent_sha TEXT,
  authored_at TIMESTAMPTZ,
  UNIQUE (repository_id, commit_sha)
);

CREATE TABLE tree_nodes (             -- file / symbol / dependency, commit-scoped
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commit_tree_id UUID NOT NULL REFERENCES commit_trees(id) ON DELETE CASCADE,
  node_type TEXT NOT NULL CHECK (node_type IN ('file','symbol','dependency')),
  path TEXT,
  symbol_name TEXT,
  node_hash TEXT NOT NULL,           -- dedup key
  embedding_id TEXT,                 -- deterministic id, see Step 8
  metrics JSONB
);
CREATE INDEX entities_by_hash ON tree_nodes (node_hash);

CREATE TABLE dependency_edges (
  from_node_id UUID NOT NULL REFERENCES tree_nodes(id) ON DELETE CASCADE,
  to_node_id UUID NOT NULL REFERENCES tree_nodes(id) ON DELETE CASCADE,
  edge_type TEXT NOT NULL,           -- 'imports', 'calls', 'owns', ...
  PRIMARY KEY (from_node_id, to_node_id, edge_type)
);

CREATE TABLE embeddings (
  embedding_id TEXT PRIMARY KEY,     -- hash(repo_id + commit_sha + path + node_hash + source_type)
  repo_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,         -- 'code' | 'pr' | 'issue' | 'comment' | 'review' | 'chat'
  metadata JSONB NOT NULL,           -- repo, commit_sha, path, symbol, author
  vector VECTOR(1024) NOT NULL
);
CREATE INDEX embeddings_ivfflat ON embeddings USING ivfflat (vector vector_cosine_ops);
```

1024, not the 1536 this section originally specified — matches `voyage-code-3`'s own default output dimension (the embedding provider this design settled on) and stays well under pgvector's practical per-index dimension ceiling. See [Vector DB & LLM Integration](/architecture/vector-search-and-llm/) §1 for the provider decision and rationale in full.

### Billing

```sql
CREATE TABLE subscriptions (
  org_id UUID PRIMARY KEY REFERENCES orgs(id) ON DELETE CASCADE,
  razorpay_customer_id TEXT,
  status TEXT NOT NULL DEFAULT 'inactive'
    CHECK (status IN ('inactive','active','past_due','cancelled')),
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  razorpay_order_id TEXT NOT NULL,
  razorpay_payment_id TEXT,
  amount_paise BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**RLS**: every tenant-scoped table gets `ENABLE ROW LEVEL SECURITY` plus a policy comparing `org_id` to a session GUC (`current_setting('app.current_org_id')`) that `apps/api` sets per request after resolving the JWT and requested `orgId` — this is what turns NFR-2.2 ("strict multi-tenant isolation") from an app-layer convention into a database-enforced guarantee.

## Step 6 — API surface

`openapi.yaml` today (existing, unchanged): Health, Auth, Users, Projects, Tasks, Files, Reports, Notifications, Payments — see the file directly for schemas. This design adds:

Every `OrgRolesGuard(...)` entry in the Auth column below is this table as originally proposed. The guard that actually shipped is `PermissionsGuard` + `@RequirePermission(...)` — same idea (an authorization check layered on top of `JwtAuthGuard`), a materially different mechanism (a resolved permission set, not a hardcoded role allow-list). See [Chapter 7](/architecture/roles-and-permissions/) for what each of these routes is actually gated by today.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/orgs`, `POST /orgs` | bearer | Already scaffolded in `src/org/` — add to `openapi.yaml` |
| `GET/PATCH/DELETE` | `/orgs/{orgId}` | bearer + `OrgRolesGuard(admin)` | ditto |
| `GET/POST` | `/orgs/{orgId}/members` | bearer + `OrgRolesGuard(admin)` | ditto |
| `GET` | `/orgs/{orgId}/repos/install-url` | bearer + `OrgRolesGuard(admin)` | Start GitHub App install/reconfigure flow |
| `POST` | `/webhooks/github` | **public**, HMAC-SHA256 verified | GitHub App webhook ingress |
| `POST` | `/webhooks/slack` | **public**, Slack signing secret verified | Slack/Discord event ingress |
| `GET` | `/projects/{projectId}/repository` | bearer | Repo state, `head_sha`, webhook health |
| `POST` | `/projects/{projectId}/repository/index` | bearer + `OrgRolesGuard(admin, lead)` | Start indexing, gated by `subscriptions.status` |
| `GET` | `/projects/{projectId}/graph/tree` | bearer | **Shipped** — accumulated file tree, folded from every commit's diff (`GraphService.getFileTree`) |
| `GET` | `/projects/{projectId}/graph/files/history` | bearer | **Shipped** — per-file commit history (`GraphService.getFileHistory`) |
| `GET` | `/projects/{projectId}/graph/ownership` | bearer | Bus-factor / knowledge-distribution graph (FR-3.1, FR-5.3 — design in [Chapter 16](/architecture/collaboration-and-impact-analytics/)) |
| `GET` | `/projects/{projectId}/graph/debt-heatmap` | bearer | Churn vs. support volume (FR-3.2) |
| `GET` | `/projects/{projectId}/graph/blast-radius?nodeId=` | bearer | Downstream dependents of a module (FR-3.3) |
| `GET` | `/projects/{projectId}/graph/tree/{nodeId}/discussions` | bearer | Diff-hunk-anchored discussion thread (FR-5.1 — see [Chapter 16](/architecture/collaboration-and-impact-analytics/)) |
| `GET` | `/projects/{projectId}/graph/impact?window=` | bearer | Explainable per-author impact scores (FR-5.2 — see [Chapter 16](/architecture/collaboration-and-impact-analytics/)) |
| `POST` | `/query` | bearer | Hybrid retrieval with citations, used by dashboard + bot (FR-4.1) |
| `GET/POST` | `/projects/{projectId}/docs-review-queue` | bearer + `OrgRolesGuard(admin, lead)` | Approve/edit/reject AI-generated docs before permanent index (FR-3.4) |

`payments/razorpay/*` stays as-is; `POST /payments/razorpay/verify` and the webhook handler additionally flip `subscriptions.status`, which is what the new endpoints above check.

## Step 7 — Auth & RBAC

:::note[Superseded by Chapter 7]
Everything below is this step **as originally designed** — a single flat `OrgRolesGuard` checking one role enum. It's kept here, unedited, as a worked example of how the design actually evolved: authorization requirements turned out more granular than "admin/lead/developer" could express (see [Roles & Permissions §"The model"](/architecture/roles-and-permissions/#the-model) for why), so `OrgRolesGuard` was replaced outright by `PermissionsGuard` — a resolved-permission-set check, not a role-name allow-list — rather than patched. The `org_role` enum this step describes didn't disappear: it's still the floor every permission check starts from (see the Step 0 table above). What changed is that a role/permission catalog now sits on top of it. Read this step for the *shape* of the problem (identity → org-scoped authorization → tenant-isolated query); read [Chapter 7](/architecture/roles-and-permissions/) for the mechanism that actually shipped.
:::

```mermaid
sequenceDiagram
  participant C as Client (web/bot)
  participant API as apps/api
  participant DB as Postgres

  C->>API: POST /auth/login {email, password}
  API->>DB: SELECT users WHERE email=...
  DB-->>API: user row (password_hash)
  API->>API: verify hash, sign accessToken (15m) + refreshToken (30d)
  API-->>C: {accessToken, refreshToken, user}

  C->>API: GET /projects/:id (Authorization: Bearer accessToken)
  API->>API: JwtAuthGuard verifies signature + expiry
  API->>API: OrgRolesGuard resolves org_id from route, checks org_members.role
  API->>DB: SET app.current_org_id; SELECT ... (RLS enforced)
  DB-->>API: rows scoped to org
  API-->>C: 200 project
```

- `JwtAuthGuard` (currently a `NotImplementedException` stub) becomes real JWT verification via `@nestjs/jwt` — replaces the placeholder noted in `STRUCTURE.md`.
- OAuth (`/auth/google`, `/auth/github`) resolves to the same `users` row via `google_id`/`github_id`, issuing the same access/refresh pair — one identity, multiple login methods.
- `OrgRolesGuard` is new: method-level `@Roles('admin')` decorator + guard that reads `org_members` for `(orgId, userId)`.
- Token encryption at rest (NFR-2.3): OAuth provider tokens (GitHub App installation tokens, Google/GitHub OAuth tokens) are AES-256 encrypted before being stored, decrypted only inside the service layer that calls the provider.

## Step 8 — Ingestion pipeline

```mermaid
sequenceDiagram
  participant GH as GitHub
  participant API as apps/api (webhook module)
  participant Q as Redis/BullMQ
  participant WRK as apps/worker
  participant PG as Postgres + pgvector

  GH->>API: POST /webhooks/github (X-Hub-Signature-256, X-GitHub-Delivery)
  API->>API: verify HMAC; 401 on mismatch
  API->>API: normalize into IngestionJob (packages/shared)
  API->>Q: enqueue on QUEUE_NAMES.ingestion, key=delivery_id
  API-->>GH: 202 Accepted

  Q->>WRK: deliver job
  WRK->>PG: idempotency check on delivery_id
  alt duplicate
    WRK-->>Q: ack, no-op
  else new
    WRK->>WRK: route by event_type (push / pull_request / issues / ...)
    WRK->>WRK: compute hashes, metrics, dependency deltas
    WRK->>PG: BEGIN; upsert commit_trees/tree_nodes/edges + embeddings; COMMIT
    alt failure
      WRK->>Q: retry with backoff
      WRK->>PG: exhausted -> dead-letter row
    end
  end
```

This is the same flow already designed in [github-integration.md](/architecture/github-integration/#end-to-end-flow) and already half-built: `packages/shared/src/types.ts` defines `IngestionJob`, `packages/shared/src/queues.ts` defines `QUEUE_NAMES.ingestion`, and `apps/worker/src/worker.ts` + `processors/github.ts`/`processors/slack.ts` already consume it. What's missing is the **producer side** — nothing in `apps/api` currently verifies a GitHub signature or pushes onto that queue. §3's `webhook/` module is that missing piece; it should construct `IngestionJob` exactly as the worker already expects it, so no processor code changes.

Idempotency, retries, DLQ, and reconciliation rules are unchanged from the GitHub Integration doc's [reliability table](/architecture/github-integration/#reliability-security-and-backpressure) — this design doesn't relax any of them, it just names where each rule is enforced (`webhook/` for signature+idempotency-key issuance, `worker` for the duplicate check and DLQ).

## Step 9 — Retrieval (hybrid graph + vector)

```mermaid
flowchart LR
  Q[POST /query] --> PARSE[Parse intent: graph filter + free text]
  PARSE --> VEC[pgvector similarity search<br/>embeddings table]
  PARSE --> GRAPH[Graph traversal<br/>tree_nodes + dependency_edges]
  VEC --> MERGE[Merge + rank]
  GRAPH --> MERGE
  MERGE --> CITE[Attach citations:<br/>repo, path, commit_sha, message/PR link]
  CITE --> SYNTH[Claude synthesis, streamed<br/>NFR-3.2 fallback on LLM failure]
  SYNTH --> OUT[Response to dashboard or bot]
```

Both the dashboard (FR-3.1–3.3) and the bot (FR-4.1) call the same `retrieval` module: graph-only queries for structural views (ownership, blast radius) skip `SYNTH` entirely, while hybrid graph+vector queries for the bot's "why does X do Y" questions (FR-4.1) route through it — an LLM call that turns merged, cited chunks into an actual answer, not just a ranked list, per the RAG definition in [requirements.md](/orientation/what-aether-is/)'s glossary. Always returns `embedding_id`/`node_hash` provenance so the caller can render a citation link back to GitHub/Slack, synthesized or not. NFR-1.1/1.2 (dashboard < 1.5s, bot first token < 1.2s) push graph queries onto indexed columns (`entities_by_hash`, `embeddings_ivfflat`) rather than full scans, cap vector `LIMIT` to keep p95 bounded, and require `SYNTH` itself to stream rather than block — see [Vector DB & LLM Integration](/architecture/vector-search-and-llm/) §2–§3 for the provider/model choice and the full sequence diagram, and NFR-3.2's cached-retrieval fallback in §14 below (also detailed there §5).

## Step 10 — Reports & docs review queue

`POST /reports` (existing endpoint) enqueues a report job instead of computing synchronously — reuse the same Redis/BullMQ path as ingestion, on a separate queue name (e.g. `reports-jobs` in `packages/shared/src/queues.ts`) so a slow report never blocks webhook processing. The worker computes `bus_factor`/`debt_heatmap`/`project_summary` from `tree_nodes`/`dependency_edges`/`module_risk_snapshot`, writes the export to object storage, flips `reports.status`, and fires a `notifications` row. The docs review queue (FR-3.4) is a thin state machine on `tree_nodes` where `source_type = 'ai_generated_doc'`: `pending → approved|edited|rejected`, only `approved`/`edited` rows are eligible for retrieval.

## Step 11 — Payments & billing gates

The [billing gates](/architecture/github-integration/#billing-gates-startup-profile) design runs on Razorpay; the gate list is unchanged from the original design, just re-pointed at Razorpay entitlement state:

| Gate | Enforced before |
| --- | --- |
| `subscriptions.status = 'active'` | `POST /projects/:id/repository/index` (start indexing) |
| `subscriptions.status = 'active'` | Flipping a repository to `live_webhook` |
| `subscriptions.status = 'active'` | Admin-triggered reindex |

Flow: `POST /payments/razorpay/orders` creates a Razorpay order for a plan → client completes checkout → `POST /payments/razorpay/verify` checks the signature server-side and marks the `payments` row `captured` → `POST /payments/razorpay/callback` (public, no guard, matches `security: []` in `openapi.yaml`) is the source of truth for subscription lifecycle (renewals, failures) and updates `subscriptions.status`. Guards on the gated endpoints above just read `subscriptions.status` — no billing logic duplicated into the authorization guard (`PermissionsGuard` as shipped, §7).

## Step 12 — Deployment topology

```mermaid
flowchart TB
  subgraph dev [Local dev — docker-compose.yml today]
    D_API[api :4000]
    D_WRK[worker]
    D_WEB[web :3000]
    D_PG[(postgres+pgvector :5432)]
    D_RD[(redis :6379)]
  end

  subgraph prod [Target production]
    LB[Load balancer / CDN]
    P_WEB[web — N replicas]
    P_API[api — N replicas]
    P_WRK[worker — 1-3 replicas,<br/>per-repo concurrency caps]
    MPG[(Managed Postgres + pgvector)]
    MRD[(Managed Redis)]
    OBJ[(Object storage: S3-compatible)]
    SEC[Secrets manager]
  end

  LB --> P_WEB
  LB --> P_API
  P_API --> MPG
  P_API --> MRD
  P_API --> OBJ
  P_API --> SEC
  MRD --> P_WRK
  P_WRK --> MPG
  P_WRK --> OBJ
```

`docker-compose.yml` already matches the dev half of this (NFR-3.1: full stack via Docker Compose); production swaps managed Postgres/Redis for the self-hosted containers and adds object storage (not yet in the compose file — needed for `payload_ref`, `files.object_key`, and `reports.object_key`) and a secrets manager for OAuth/Razorpay/GitHub App credentials.

## Step 13 — Security

| Concern | Mechanism |
| --- | --- |
| Webhook authenticity | HMAC-SHA256 over `X-Hub-Signature-256`; reject non-matching with `401` (§8) |
| Tenant isolation | Postgres RLS on `org_id`, session GUC set per request (§5) |
| RBAC | `JwtAuthGuard` + `PermissionsGuard` resolving a permission set from `org_role` plus any assigned custom role (§7, as shipped — supersedes the flat `OrgRolesGuard(admin\|lead\|developer)` this step originally specified) |
| Token-at-rest | AES-256 for stored OAuth/installation tokens (NFR-2.3) |
| Replay protection | Unique `(delivery_id)` + bounded time window (§8) |
| Secrets | Environment via secrets manager in prod, `.env.example` only for local dev |
| Input validation | `class-validator` + a global `ValidationPipe` on every DTO — not yet installed per `STRUCTURE.md`, required before any endpoint leaves stub status |

## Step 14 — Observability & reliability

Track per [requirements.md](/orientation/what-aether-is/#non-functional-requirements) NFR-1.x/3.2: ingestion rate by event type, queue lag, webhook→done latency, retry/DLQ counts, reconciliation backlog (every `tree_nodes.embedding_id` must exist in `embeddings`). Alert on sustained retries, growing queue lag, or vector-sync drift. On LLM failure in the retrieval path, fall back to the last cached graph-only result rather than failing the request (NFR-3.2) — webhooks are never dropped to protect this path; they degrade to DLQ instead.

## Step 15 — NFR traceability

| NFR | Design element |
| --- | --- |
| NFR-1.1 dashboard p95 < 1.5s | Indexed graph queries (§9), pagination on all list endpoints (existing `PaginationQueryDto`) |
| NFR-1.2 bot first token < 1.2s | Vector index (`ivfflat`), bounded `LIMIT`, cached-fallback (§14) |
| NFR-1.3 ~500 webhooks/min | Redis/BullMQ backpressure (§8), 1-3 worker replicas with per-repo concurrency caps (§12) |
| NFR-2.1 RBAC | `PermissionsGuard` + `org_role` enum + custom role/permission catalog (§7, as shipped) |
| NFR-2.2 tenant isolation | RLS on `org_id` (§5) |
| NFR-2.3 encrypted OAuth tokens | AES-256 at rest (§13) |
| NFR-3.1 Docker Compose | `docker-compose.yml` (§12) |
| NFR-3.2 graceful LLM degradation | Cached-retrieval fallback (§14) |

## Step 16 — Gaps and build order

Concrete, in the order the [final-report.md 12-week plan](/appendix/final-report/#12-week-plan) already implies:

1. **DB/ORM wiring** — nothing in `apps/api` talks to Postgres yet (`STRUCTURE.md` lists this as not-yet-installed). Pick Prisma or TypeORM, wire it into every service currently throwing `NotImplementedException`.
2. **`ValidationPipe` + `class-validator`** on all DTOs — currently plain classes with no runtime validation.
3. **Real `JwtAuthGuard`** — replace the placeholder with `@nestjs/passport` + `passport-jwt`; add `passport-google-oauth20`/`passport-github2` for the OAuth routes.
4. ~~**`OrgRolesGuard`** (§7)~~ — **done, but not as this step specified it.** The `admin \| lead \| developer` enum landed as planned, but the enforcement layer shipped as `PermissionsGuard` + a role/permission catalog instead of a flat per-route role allow-list — see [Chapter 7](/architecture/roles-and-permissions/) for the mechanism and why it changed shape.
5. **`webhook/` module** in `apps/api` — the highest-leverage gap, since `apps/worker` already has consumers waiting for jobs nothing currently produces.
6. **RLS policies** — add alongside the DB wiring in step 1, not after; retrofitting RLS onto a populated table is riskier than starting with it.
7. **Object storage** — add a service (S3-compatible) and wire `files`, `reports`, and `payload_ref` to it instead of leaving `object_key` fields unpopulated.
8. **`/orgs/*` in `openapi.yaml`** — the routes exist in code (`src/org/`) but aren't in the contract; add them so the spec stays the source of truth per `STRUCTURE.md`'s own convention.
9. **Embeddings/LLM integration** — worker Postgres pool (the worker has no `pg` dependency or client at all today), a real `EmbeddingPipeline`, repository-UUID resolution for `embeddings.repo_id` (same pre-existing gap `GraphStore` already has, called out in `infra/postgres/init.sql`'s own comments), the `retrieval` module's real implementation, and the docs-generation queue/processor. Full detail, provider choice, and build order in [Vector DB & LLM Integration](/architecture/vector-search-and-llm/) §7.

## Step 17 — Future architecture directions (not yet designed)

Ideas captured for later consideration — explicitly **not** part of the current build
order (Step 16), not designed, not scheduled. Recorded here so they aren't lost, and
so nothing built in the meantime accidentally forecloses them.

### Bring-your-own-database (BYOD)

Let a client keep their actual data (code graph, embeddings, whatever Aether
currently stores in the hosted Postgres/pgvector instance) in a database *they*
control, instead of Aether's multi-tenant store. Sketch of the shape, as
discussed: the client installs a separate companion application — not `apps/web`,
a distinct client-side/on-prem application — on their own infrastructure. That
companion talks to the client's own database directly; Aether's hosted platform
becomes more of an orchestration/control-plane layer talking to the companion app,
rather than the thing holding the client's data itself.

Motivation, as far as it's been discussed: data sovereignty/privacy for clients
unwilling to have their codebase's derived data (embeddings, graph structure) sit in
a shared multi-tenant store, without giving up the hosted product experience
entirely.

Explicitly unresolved / not decided: what the companion app's protocol to the
control plane looks like, how ingestion/webhook processing splits between hosted and
client-side, auth model for the companion app, how this interacts with the
multi-tenant `orgs`/RBAC model in Step 4 and Step 7, licensing/deployment story for
the companion app itself. None of this should be inferred or designed from this
paragraph alone — treat it as a flag that the idea exists, not a spec.

### Bring-your-own-model (BYOM)

Two distinct things, worth not conflating (see [Vector DB & LLM Integration](/architecture/vector-search-and-llm/) §6 for
the full version):

**Built**: operator-level provider switching. `packages/shared/src/llm/` ships four
generation providers (Claude, Gemini, OpenAI, DeepSeek) behind one dispatcher, selected
via `RETRIEVAL_PROVIDER`/`DOCS_GENERATION_PROVIDER` env vars — whoever deploys Aether
picks which provider(s) the whole instance bills to, as a cost/performance lever. This
was built this pass in direct response to a cost concern with the original single-
provider (Claude-only) design, not speculative scope.

**Still not designed or scheduled**: per-tenant BYOM — an individual *client* of a
deployed Aether instance supplying their **own** API key so their usage bills to their
account instead of the platform's, same underlying motivation as BYOD above (cost/
data-sovereignty) but for the LLM/embedding call path instead of the data store. That's
a materially bigger feature (per-tenant credential storage, routing by tenant rather
than by process-wide env var) and remains genuinely uncommitted. What the
provider-switching work above happens to preserve for it: every provider client's
public functions return plain, provider-agnostic shapes rather than leaking SDK types
into callers, so extending the dispatcher to route by tenant ID instead of env var
wouldn't require touching any call site.

## Related docs

- [Software Requirements](/orientation/what-aether-is/)
- [GitHub Integration](/architecture/github-integration/)
- [Vector DB & LLM Integration](/architecture/vector-search-and-llm/) — embedding provider, generation model choice, the RAG bot flow, docs generation, NFR-3.2's failure contract
- [Repository Structure](/orientation/repository-map/)
- [Final Project Report](/appendix/final-report/)
- [`apps/api/STRUCTURE.md`](https://github.com/SumitJoshiGIT/Final-Year-Major-Project/blob/main/apps/api/STRUCTURE.md) — module-by-module detail for the control plane this design extends

---

**Continue to [Chapter 5: Authentication](/architecture/authentication/)** — the first slice of this design built out in full: how a person actually gets in.
