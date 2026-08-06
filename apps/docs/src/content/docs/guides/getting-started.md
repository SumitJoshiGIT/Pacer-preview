---
title: Getting Started
description: Install dependencies and run the AetherIntel stack locally.
sidebar:
  order: 0
---

Get a working local environment in a few minutes. You will run Postgres/Redis via Docker, then start the API, worker, and web app.

## Prerequisites

| Tool | Notes |
| --- | --- |
| Node.js LTS + npm | Use the same major version as CI when possible |
| Docker + Docker Compose | Required for Postgres and Redis |

Clone the monorepo and work from the repository root (not `apps/docs/`). Markdown lives at `docs/` (symlink into the Starlight content collection).

## 1. Install dependencies

```bash
npm ci
```

This installs workspace packages under `apps/*` and `packages/*`.

## 2. Start infrastructure

```bash
docker compose up --build
```

Leave this terminal running. It brings up Postgres (with init SQL) and Redis for queues.

## 3. Start application services

Open three terminals from the repo root:

```bash
npm run dev:api
```

```bash
npm run dev:worker
```

```bash
npm run dev:web
```

| Service | Role |
| --- | --- |
| `dev:api` | HTTP API, health checks, webhook ingress |
| `dev:worker` | BullMQ consumers (GitHub/Slack processors) |
| `dev:web` | Next.js dashboard |

## Verify

- API health responds (check your API health route)
- Worker logs show a successful Redis connection
- Web app loads in the browser

## Next steps

- [Developer Workflow](../developer-workflow/) — branching, PR checklist, common failures
- [Testing Strategy](../testing/) — where tests live and how to run them
- [Repository Structure](../../architecture/repository-structure/) — what each package owns
- [GitHub Integration](../../architecture/github-integration/) — webhook → queue → graph/vector flow
