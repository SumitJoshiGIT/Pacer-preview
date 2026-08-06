# GitHub Integration Design (FR1)

## 1) Scope

This document defines the GitHub integration data flow for:

- repository onboarding and configuration via GitHub App
- webhook ingestion for `push`, `pull_request`, `issues`, and discussion events
- worker-side deterministic processing
- graph/vector persistence model

FR2 is out of scope in this document.

---

## 2) Core constraints (fixed)

1. Postgres stores only graph structure and deterministic metadata (no raw code content).
2. Code-derived content is embedded and stored in the vector database.
3. Tree/graph nodes store an `embedding_id` reference to vector records.
4. Any deterministic figure derived from code (hashes, metrics, dependency edges, identifiers) is computed by workers only.

---

## 3) End-to-end DFD (whole integration)

```mermaid
flowchart LR
  U[User in App UI] --> API[Backend API]
  API --> CFG[Configure Repositories]
  CFG --> GHAPP[GitHub App Install/Reconfigure URL]
  GHAPP --> GH[GitHub]

  GH -->|installation/repo selection webhooks| WH[Webhook API]
  GH -->|push / pull_request / issues / comments webhooks| WH

  WH --> NORM[Verify Signature + Normalize Event]
  NORM --> MQ[(Message Queue)]
  MQ --> WK[Ingestion Worker]

  WK --> DET[Deterministic Processing<br/>tree/hash/metrics/dependencies]
  DET --> PG[(Postgres Graph DB)]
  DET --> IDX[(Dependency Index Cache)]

  WK --> EMB[Embedding Pipeline]
  EMB --> VDB[(Vector DB)]

  PG <-->|embedding_id references| VDB

  WK --> OBS[Logs + Metrics + Traces]
  WK --> DLQ[(Dead Letter Queue)]
```

---

## 4) Worker DFD (event processing internals)

```mermaid
flowchart TD
  Q[(Message Queue)] --> P1[1. Consume Event]
  P1 --> P2[2. Verify Repo State + Idempotency]

  P2 -->|duplicate| P10[10. Mark Done/Ack]
  P2 -->|new| P3[3. Route by Event Type]

  P3 -->|push| P4[4A. Fetch Changed Files/Diff]
  P3 -->|pull_request| P5[4B. Fetch PR Delta + Metadata]
  P3 -->|issues/comments/reviews| P6[4C. Extract Discussion Payload]

  P4 --> P7[5. Compute Tree/Node Hashes + Deterministic Metrics]
  P5 --> P7
  P7 --> P8[6. Compare Hashes + Update Graph/Deps]
  P8 --> PG[(Postgres Graph DB)]

  P6 --> P9[7. Build Embedding Inputs]
  P8 --> P9
  P9 --> P11[8. Upsert Vector Records]
  P11 --> VDB[(Vector DB)]

  P8 --> P10
  P11 --> P10

  P10 --> O[Observability]
  P8 -->|failure| R[Retry/Reconcile]
  P11 -->|failure| R
  R --> DLQ[(Dead Letter Queue)]
```

---

## 5) Event payload treatment strategy

### 5.1 Common webhook envelope

Process for all events:

- headers: `X-GitHub-Event`, `X-GitHub-Delivery`, `X-Hub-Signature-256`
- body: event payload with `repository`, `sender`, and `installation` (for GitHub App)

### 5.2 Normalized internal event contract

Every webhook is normalized before queueing:

- `delivery_id` (from `X-GitHub-Delivery`)
- `event_type` (`push`, `pull_request`, `issues`, `issue_comment`, `pull_request_review`, `pull_request_review_comment`, installation events)
- `action` (if present)
- `repo_id`, `repo_full_name`
- `installation_id`
- `entity_id` (commit SHA / PR number / issue number / comment ID)
- `occurred_at`
- `payload_ref` (stored raw payload reference)
- `idempotency_key`

### 5.3 Event handling matrix

| Event | Key actions | Worker treatment |
| --- | --- | --- |
| `push` | branch updates, created/deleted/forced | Fetch changed files, compute tree/node hashes, compare with stored hashes, update graph + dependency edges, generate/update embeddings and `embedding_id` links |
| `pull_request` | `opened`, `synchronize`, `edited`, `closed`, `reopened` | Ingest PR metadata and embed PR title/body. Recompute code graph only when `head.sha` changes (typically `synchronize`); if no head change, process metadata/vector updates only. Link records to repo + head/base SHA + graph refs |
| `issues` | `opened`, `edited`, `closed`, `reopened`, label changes | Ingest issue metadata, embed title/body, update lifecycle state |
| `issue_comment` | created/edited/deleted | Embed comment text, attach issue/PR context metadata, link to graph refs if resolvable |
| `pull_request_review` | submitted/edited/dismissed | Embed review body and metadata, link to PR/head SHA |
| `pull_request_review_comment` | created/edited/deleted | Embed inline review comment, link file path/line + commit SHA where possible |
| installation/repo selection | added/removed repositories | Upsert repository allowlist/state and webhook processing eligibility |

---

## 6) Repository onboarding and gating

Single user flow: **Configure Repositories**.

1. User clicks Configure Repositories in app.
2. If app not installed: redirect to install URL.
3. If already installed: redirect to reconfigure URL.
4. GitHub sends updated installation/repository webhook payload.
5. System updates repository access set.
6. Repository remains non-live until indexing reaches required checkpoint.

Suggested states:

- `connected`
- `indexing`
- `indexed`
- `live_webhook`
- `disabled`
- `error`

Webhook processing policy:

- process code-changing events only in `live_webhook` (or explicitly queued/deferred during `indexing`)

---

## 7) Storage model

### 7.1 Postgres Graph DB (no raw code)

Stores:

- repository/commit/tree/file/symbol/dependency nodes and edges
- deterministic hashes (file hash, subtree hash, symbol signature hash)
- deterministic metrics (loc, complexity, import count, etc.)
- `embedding_id` references
- event status/idempotency markers

Does not store:

- raw file contents

### 7.2 Vector DB

Stores:

- code embeddings (for changed code entities)
- PR/issue/comment/review text embeddings
- metadata: repo, commit SHA, file path, symbol, author, timestamp, source type

### 7.3 Branch, commit, and tree versioning model

- Branches do not own trees. A branch is a mutable pointer to a commit SHA (`head_sha`).
- Trees are commit-scoped immutable snapshots.
- For each new commit, workers add commit-scoped tree/file/symbol records for that commit; old commit snapshots remain unchanged.
- If multiple branches point to the same commit SHA, they share the same tree snapshot.

Suggested records:

- `branches(repo_id, branch_name, head_sha, updated_at)`
- `tree_nodes(repo_id, commit_sha, path, node_hash, parent_path, embedding_id, ...)`

Interpretation rule:

- "update tree" means adding/updating nodes for the new commit snapshot and moving branch pointer, never mutating historical commit snapshots.

### 7.4 Version tracking vs deduplication

- Version tracking lives in commit-scoped tree data (`tree_nodes` keyed by `commit_sha`).
- Deduplication/reuse lives in a hash index table.

Suggested dedup index:

- `entities_by_hash(node_hash, canonical_entity_id, first_seen_commit_sha, last_seen_commit_sha, ...)`

Behavior:

- Multiple commit-scoped tree nodes can reference the same `node_hash`.
- This preserves historical versions while reducing recomputation and storage duplication.

---

## 8) Atomic graph/vector updates

Target requirement: graph and vector updates are atomic for each processed unit.

Implementation options:

1. **Strict atomicity (preferred for requirement):** use Postgres + pgvector in one transaction.
2. **External vector DB:** use transactional outbox + reconciliation (operationally reliable but not strict cross-system ACID atomicity).

---

## 9) Deterministic processing rules

Worker must deterministically compute from code:

- node identifiers and hashes
- subtree hashes
- dependency edges
- deterministic metrics
- deterministic `embedding_id` (for idempotent retries and linking)

Recommended `embedding_id` basis:

`hash(repo_id + commit_sha + file_path + node_hash + source_type)`

---

## 10) Reliability rules

1. Idempotency key uniqueness (`delivery_id` + fallback deterministic key).
2. Per-event processing states: `received -> processing -> done/failed`.
3. Retry with bounded attempts and backoff.
4. Move exhausted failures to DLQ.
5. Reconciliation job verifies every graph `embedding_id` exists in vector DB.

---

## 11) Security controls

1. Verify `X-Hub-Signature-256` using HMAC-SHA256 with the GitHub App webhook secret.
2. Reject missing/invalid signatures with `401`.
3. Enforce replay protection using `X-GitHub-Delivery` uniqueness and a replay window (for example, 24 hours).
4. Store webhook secret in secure secret management and rotate periodically with dual-secret cutover support.
5. Minimize payload exposure in logs (mask tokens, redact sensitive fields).

---

## 12) Rate limits and backpressure

1. Respect GitHub API limits and secondary rate limits; use exponential backoff with jitter for `403/429`.
2. Partition queue workload by repository to avoid one noisy repository starving others.
3. Use per-repository concurrency caps in workers.
4. Use bounded retries; route exhausted attempts to DLQ.
5. Trigger deferred processing when dependency systems (GitHub API, vector DB) are degraded.

---

## 13) Ordering and consistency rules

1. Preserve processing order per `(repo_id, branch_name)` for push-derived code updates.
2. Allow cross-branch parallelism for throughput.
3. Handle out-of-order deliveries via idempotency + commit ancestry checks.
4. On force-push or ancestry mismatch, enqueue targeted reindex from merge-base (or full branch reindex when required).
5. For PR events, only trigger code recomputation when `pull_request.head.sha` changes.

---

## 14) Failure playbooks

### 14.1 Vector upsert failure

- Keep graph transaction result (or outbox record) and mark sync state pending.
- Retry with backoff.
- If retries exceed threshold, send to DLQ and alert.
- Reconciliation job backfills missing vector records and clears pending state.

### 14.2 GitHub diff/file fetch failure

- Retry with bounded attempts and backoff.
- If persistent, mark event failed and enqueue targeted reprocess.
- If repeated on same branch/PR head, trigger branch/PR reindex job.

### 14.3 Hash/indexer processing failure

- Mark processing unit failed with reason code.
- Preserve partial diagnostics (timings, file path, stage).
- Retry safe stages idempotently; if repeated failure, route to DLQ.

---

## 15) Event contract and versioning

1. Maintain a normalized event schema (`github.webhook.normalized.v1`).
2. Include `schema_version` in normalized records.
3. Treat schema changes as additive when possible.
4. For breaking changes, publish `v2` and run dual-read migration until cutover.
5. Validate normalized payloads against schema before enqueue.

---

## 16) Observability and SLOs

Track:

- webhook ingestion rate by event type
- queue lag and worker throughput
- processing latency (webhook received -> done)
- error/retry/DLQ counts
- reconciliation backlog size

Suggested SLOs:

1. p95 webhook-to-processed latency under defined target (set per environment).
2. DLQ rate below agreed threshold.
3. Reconciliation lag below agreed threshold.
4. Alert on sustained retry spikes, queue lag growth, or vector sync drift.

---

## 17) Data retention and deletion

1. Define retention for raw payload references and processing logs (for example, 30-90 days).
2. Keep deterministic graph snapshots and vector records per organizational policy.
3. On repository removal/uninstall, set repository state to `disabled` immediately.
4. Apply deletion policy (soft-delete + delayed purge, or immediate purge) consistently across graph and vector stores.
5. Keep auditable tombstone metadata for compliance and operational traceability.

---

## 18) Infrastructure profile (startup scale)

Use this profile as the default deployment for early-stage execution:

1. Frontend + API + webhook service: Next.js + Node.js TypeScript service behind a managed load balancer.
2. Queue: Redis with BullMQ (managed Redis preferred).
3. Worker pool: 1-3 autoscaled workers with per-repository concurrency caps.
4. Database: managed PostgreSQL with `pgvector` and relational graph tables.
5. Object storage: store payload references/artifacts only (no raw code in Postgres).
6. Observability: centralized logs, queue lag metrics, failure alerts, and tracing baseline.
7. Security: TLS everywhere, webhook signature verification, secrets in managed secret store.

---

## 19) Frontend capabilities design (MVP)

### 19.1 Primary screens

1. **Organization setup**
   - Connect GitHub App
   - Configure repositories
   - Show install/reconfigure status

2. **Repository dashboard**
   - Repository state (`connected`, `indexing`, `indexed`, `live_webhook`, `error`)
   - Last indexed commit SHA
   - Webhook health summary and latest events

3. **Indexing control**
   - `Index Codebase` action
   - Cost estimate preview before start
   - Live progress (queued, processing, completed, failed)

4. **Webhook events monitor**
   - Filter by event type (`push`, `pull_request`, `issues`, comments/reviews)
   - Processing status timeline (`received`, `processing`, `done`, `failed`, `DLQ`)
   - Retry / reprocess controls for authorized roles

5. **Code intelligence view**
   - File/module dependency graph
   - Node hash/version metadata
   - Linked PR/issue/comment context (via `embedding_id` references)

### 19.2 Core UX rules

1. Disable code-processing actions until repository reaches indexing eligibility.
2. Surface branch pointer and commit snapshot context clearly (avoid ambiguity between branch and commit versions).
3. Show deterministic-processing provenance (which commit, which hashes, which worker run).
4. Provide explicit failure reasons and remediation actions.

### 19.3 MVP role permissions

- **Admin**: configure repos, trigger indexing/reindexing, retry failed events, view all telemetry.
- **Lead**: view dashboards, inspect failures, trigger limited reprocess operations.
- **Developer**: read-only visibility into repository/index status and knowledge graph views.

---

## 20) Stripe billing integration (startup profile)

### 20.1 Purpose

Stripe billing controls paid access and usage limits without coupling billing logic to GitHub event processing internals.

### 20.2 Billing flow

1. Organization admin selects a plan from Billing page.
2. Backend creates Stripe Checkout session and redirects user.
3. Stripe sends webhook events to billing webhook endpoint.
4. Backend validates Stripe signature and updates subscription state in Postgres.
5. Entitlements are recalculated and enforced in API + worker admission checks.

### 20.3 Entitlement gating points

Enforce plan checks before:

- enabling `live_webhook` for repositories
- starting `Index Codebase` jobs
- reindex/reprocess admin operations

When billing state is `past_due` or `canceled`:

- block new indexing jobs
- keep dashboard read access (recommended)
- optionally throttle or pause non-critical processing

### 20.4 Stripe webhook events to handle

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`

Idempotency:

- store processed Stripe event IDs and reject duplicates

### 20.5 Minimal billing schema

- `billing_customers(org_id, stripe_customer_id, created_at)`
- `billing_subscriptions(org_id, stripe_subscription_id, plan_code, status, current_period_end, updated_at)`
- `billing_usage(org_id, metric_name, usage_value, period_start, period_end, updated_at)`
- `billing_events(stripe_event_id, event_type, processed_at, status, details)`

Suggested metrics:

- repositories_connected
- indexing_jobs_started
- embeddings_generated
- webhook_events_processed

### 20.6 API endpoints (minimum)

- `POST /api/billing/checkout-session`
- `POST /api/billing/webhook` (Stripe signature verified)
- `POST /api/billing/portal-session`
- `GET /api/billing/summary`

### 20.7 Security and reliability

1. Verify Stripe webhook signatures.
2. Apply retries and durable logging for billing webhook handling.
3. Keep entitlement checks server-side only (never trust client state).
4. Emit audit logs for plan changes and billing state transitions.
