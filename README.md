# AetherIntel Monorepo Boilerplate

SRS-aligned starter scaffold for:

- Next.js dashboard (`apps/web`)
- Fastify webhook API (`apps/api`)
- BullMQ ingestion worker (`apps/worker`)
- Shared TypeScript package (`packages/shared`)
- Docker Compose stack with PostgreSQL + pgvector and Redis

## Project Docs

- [Code of Conduct](docs/CODE_OF_CONDUCT.md)
- [Folder Structure](docs/FOLDER_STRUCTURE.md)

## Folder Structure

```text
apps/
  api/
  web/
  worker/
infra/
  postgres/
packages/
  shared/
```

## Quick Start

1. Install dependencies:

```bash
npm install
```

2. Run type checks:

```bash
npm run typecheck
```

3. Build all apps:

```bash
npm run build
```

4. Start infra/services with Docker:

```bash
docker compose up --build
```

## Local Dev Commands

```bash
npm run dev:web
npm run dev:api
npm run dev:worker
```
