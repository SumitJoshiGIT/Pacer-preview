# Aether

Codebase & developer intelligence platform — ownership visibility, technical debt signals, and cited answers from code + chat.

## Documentation

**Live site:** [https://sumitjoshigit.github.io/Final-Year-Major-Project/](https://sumitjoshigit.github.io/Final-Year-Major-Project/)

| Section | Contents |
| --- | --- |
| [Getting Started](docs/guides/getting-started.md) | Install, Docker infra, run API / worker / web |
| [Developer Workflow](docs/guides/developer-workflow.md) | Branching, PR checklist, troubleshooting |
| [Testing Strategy](docs/guides/testing.md) | Vitest layout, TDD cycle, CI expectations |
| [Software Requirements](docs/architecture/requirements.md) | Product scope, FRs / NFRs, stack |
| [Repository Structure](docs/architecture/repository-structure.md) | Monorepo map |
| [GitHub Integration](docs/architecture/github-integration.md) | Webhooks → queue → graph / vector design |
| [System Design](docs/architecture/system-design.md) | End-to-end architecture, data model, and request flows — reconciles docs against the current boilerplate |
| [Authentication](docs/architecture/authentication.md) | Session vs JWT, Better Auth routes, OAuth flow, frontend integration plan |
| [Final Project Report](docs/architecture/final-report.md) | Timeline, ownership, evaluation |
| [Agent Prompts](docs/agents/prompts.md) | Mentoring / architecture system prompts |
| [Code of Conduct](docs/guides/code-of-conduct.md) | Contributor norms |

`docs/` at the repo root is a symlink to `apps/docs/src/content/docs` (edit markdown there). The Starlight site lives in `apps/docs`.

```bash
# run docs locally
pnpm --filter docs dev
# → http://localhost:4321/Final-Year-Major-Project/
```

## Apps

| Path | Role |
| --- | --- |
| `apps/web` | Next.js dashboard |
| `apps/api` | NestJS control-plane + webhook API |
| `apps/worker` | BullMQ ingestion workers |
| `apps/docs` | Starlight documentation site |
| `packages/shared` | Shared TypeScript types & queue helpers |
| `infra/postgres` | Postgres init SQL (pgvector) |

## Folder structure

```text
apps/
  api/
  web/
  worker/
  docs/          # Starlight site
docs/            # symlink → apps/docs/src/content/docs
infra/
  postgres/
packages/
  shared/
```

## Quick start

```bash
# 1. Install workspace deps
pnpm install --frozen-lockfile

# 2. Copy each app's env template and fill in real values — docker-compose
#    and each app read their own .env (gitignored), not the tracked
#    .env.example
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
cp apps/worker/.env.example apps/worker/.env

# 3. Start Postgres + Redis (infra only — name the services explicitly, or
#    a bare `docker compose up` also builds/starts api/worker/web from their
#    Dockerfiles, which then fight step 4's pnpm dev processes for the same
#    ports). --build isn't needed here either: these two use prebuilt
#    images, not a local Dockerfile.
docker compose up -d postgres redis

# 4. Run services (separate terminals)
pnpm run dev:api
pnpm run dev:worker
pnpm run dev:web
```

Useful gates:

```bash
pnpm run typecheck
pnpm run build
pnpm run test
pnpm run ci
```

## License / conduct

See [Code of Conduct](docs/guides/code-of-conduct.md). Contributions should follow the [Developer Workflow](docs/guides/developer-workflow.md).
