---
title: 'Chapter 3: Finding Your Way Around the Repo'
description: Monorepo layout for apps, packages, infrastructure, and documentation.
slug: orientation/repository-map
---

:::note[Chapter 3 · Part I — Orientation]
**What you'll learn:** the monorepo layout — what lives where, and which package owns which responsibility — so every file path mentioned in Part II actually means something to you. **Builds on:** [Chapter 2](/orientation/getting-started/)'s running stack.
:::

Aether is a pnpm workspaces monorepo. Change application code under `apps/` and `packages/`; treat build outputs as disposable.

## Layout

```mermaid
flowchart LR
  ROOT[repo root]
  ROOT --> APPS[apps/]
  ROOT --> PKGS[packages/]
  ROOT --> INFRA[infra/]
  ROOT --> DOCSLINK["docs/ symlink"]

  APPS --> API[api]
  APPS --> WEB[web]
  APPS --> WRK[worker]
  APPS --> DOCAPP[docs]
  PKGS --> SHARED[shared]
  DOCSLINK -.->|points to| CONTENT[src/content/docs]
  DOCAPP --> CONTENT
```

```text
apps/
  api/       # NestJS control-plane API + webhooks
  web/       # Next.js dashboard
  worker/    # BullMQ processors
  docs/      # Starlight documentation site
docs/        # symlink → apps/docs/src/content/docs (edit markdown here)
infra/
  postgres/  # DB init SQL
packages/
  shared/    # shared types, queue names, utils
```

## Apps

### `apps/api`

NestJS control-plane API: auth, users, orgs (multi-tenancy), projects, tasks, files, reports, notifications, and Razorpay payments — plus GitHub/Slack webhook ingress and hybrid graph/vector retrieval. Routes, DTOs, and typed method signatures are wired up per [`openapi.yaml`](https://github.com/SumitJoshiGIT/Final-Year-Major-Project/blob/main/apps/api/openapi.yaml); see [System Design](/architecture/system-design/) for the full request-flow picture.

| Path | Purpose |
| --- | --- |
| `src/main.ts` | Entry point, global prefix `api/v1` |
| `src/app.module.ts` | Root module, imports every feature module |
| `src/auth/` | Register/login/refresh/logout, Google/GitHub OAuth, `JwtAuthGuard` |
| `src/user/`, `src/org/` | User profiles; org (tenant) CRUD + membership/RBAC |
| `src/project/`, `src/task/` | Projects (own a linked GitHub repository) and their tasks |
| `src/file/`, `src/report/`, `src/notification/` | Uploads, generated reports, read-only notifications |
| `src/payment/` | Razorpay orders, signature verification, webhook callback |
| `src/webhook/`, `src/integrations/github/`, `src/retrieval/` *(planned)* | GitHub/Slack webhook ingress, repo onboarding, graph+vector query — see [System Design §3](/architecture/system-design/#step-3--module-map-inside-appsapi) |
| `src/common/` | Shared DTOs/interfaces (pagination, etc.) |

### `apps/web`

Next.js App Router dashboard.

| Path | Purpose |
| --- | --- |
| `app/` | Pages, layouts, global styles |
| `components/` | UI building blocks |

### `apps/worker`

Consumes queue jobs and runs deterministic processors (GitHub, Slack, embeddings). Pipeline stages are typed and wired up, matching `apps/api`'s stub convention: an unimplemented stage throws `NotImplementedError` rather than silently no-op'ing, so a job fails loudly, retries, and lands on the dead-letter queue instead of pretending to succeed.

| Path | Purpose |
| --- | --- |
| `src/index.ts` | Entry |
| `src/config.ts` | Env / runtime config (`REDIS_URL`, concurrency) |
| `src/worker.ts` | Bootstrap: BullMQ `Worker`, idempotency check, dead-letter wiring |
| `src/processors/` | Per-integration processors (GitHub, Slack/Discord) |
| `src/pipeline/idempotency.ts` | `IdempotencyStore` — dedup on `delivery_id` |
| `src/pipeline/graph-store.ts` | `GraphStore` — commit/tree/node/dependency-edge writer |
| `src/pipeline/embeddings.ts` | `EmbeddingPipeline` + deterministic `computeEmbeddingId` |
| `src/pipeline/dead-letter.ts` | `DeadLetterQueue` — BullMQ queue for exhausted retries |
| `src/pipeline/reconcile.ts` | Graph ↔ vector-store reconciliation check |

## Packages

### `packages/shared`

Shared TypeScript used by API and worker (and optionally web).

| Path | Purpose |
| --- | --- |
| `src/queues.ts` | Queue name constants |
| `src/types.ts` | Shared contracts |
| `src/index.ts` | Public exports |

Build shared first when types change:

```bash
pnpm --filter @aetherintel/shared build
```

## Infra and docs

| Path | Purpose |
| --- | --- |
| `infra/postgres/init.sql` | Schema / bootstrap for local Postgres |
| `apps/docs/` | Starlight site (config, build, deps) |
| `docs/` | Symlink to markdown content (`apps/docs/src/content/docs`) |

## Root files you will touch

| File | Purpose |
| --- | --- |
| `docker-compose.yml` | Local Postgres + Redis (and related) |
| `openapi.yaml` | API contract |
| `package.json` | Workspace scripts (`dev:*`, `test`, `ci`) |
| `pnpm-workspace.yaml` | Workspace package globs + build-script allowlist |
| `tsconfig.base.json` | Shared TS config |

## Do not commit / edit

- `dist/`, `.next/`, `tsconfig.tsbuildinfo` — generated artifacts

## Related docs

- [Getting Started](/orientation/getting-started/)
- [GitHub Integration](/architecture/github-integration/)

---

**Continue to [Chapter 4: System Design](/architecture/system-design/)** — start of Part II, where these packages' actual architecture gets built up piece by piece.
