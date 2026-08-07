# AetherIntel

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
| [Final Project Report](docs/architecture/final-report.md) | Timeline, ownership, evaluation |
| [Agent Prompts](docs/agents/prompts.md) | Mentoring / architecture system prompts |
| [Code of Conduct](docs/guides/code-of-conduct.md) | Contributor norms |

`docs/` at the repo root is a symlink to `apps/docs/src/content/docs` (edit markdown there). The Starlight site lives in `apps/docs`.

```bash
# run docs locally
npm run dev --workspace docs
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
npm ci

# 2. Start Postgres + Redis
docker compose up --build

# 3. Run services (separate terminals)
npm run dev:api
npm run dev:worker
npm run dev:web
```

Useful gates:

```bash
npm run typecheck
npm run build
npm run test
npm run ci
```

## License / conduct

See [Code of Conduct](docs/guides/code-of-conduct.md). Contributions should follow the [Developer Workflow](docs/guides/developer-workflow.md).
