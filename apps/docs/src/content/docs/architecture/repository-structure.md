---
title: Repository Structure
description: Monorepo layout for apps, packages, infrastructure, and documentation.
sidebar:
  order: 2
---

AetherIntel is a npm workspaces monorepo. Change application code under `apps/` and `packages/`; treat build outputs as disposable.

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
  api/       # Fastify HTTP API + webhooks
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

HTTP surface for health, webhooks, and configuration.

| Path | Purpose |
| --- | --- |
| `src/index.ts` | Entry point |
| `src/config.ts` | Env / runtime config |
| `src/queue.ts` | Queue wiring |
| `src/routes/` | Health, webhooks, etc. |
| `src/services/` | Shared request/service logic |

### `apps/web`

Next.js App Router dashboard.

| Path | Purpose |
| --- | --- |
| `app/` | Pages, layouts, global styles |
| `components/` | UI building blocks |

### `apps/worker`

Consumes queue jobs and runs deterministic processors (GitHub, Slack, embeddings).

| Path | Purpose |
| --- | --- |
| `src/index.ts` | Entry |
| `src/worker.ts` | Bootstrap |
| `src/processors/` | Per-integration processors |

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
npm run build --workspace @aetherintel/shared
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
| `tsconfig.base.json` | Shared TS config |

## Do not commit / edit

- `dist/`, `.next/`, `tsconfig.tsbuildinfo` — generated artifacts

## Related docs

- [Getting Started](../../guides/getting-started/)
- [GitHub Integration](../github-integration/)
