# Folder Structure

This repository is organized as a small monorepo with separate apps, shared code, infrastructure, and documentation.

## Top-Level Layout

```text
apps/
  api/
  web/
  worker/
docs/
infra/
  postgres/
packages/
  shared/
```

## What Each Folder Is For

### `apps/api`

Fastify-based backend API for health checks, webhook handling, queue setup, and service configuration.

Key files and folders:

- `src/index.ts` - application entry point.
- `src/config.ts` - runtime configuration and environment handling.
- `src/queue.ts` - queue setup and integration helpers.
- `src/routes/` - HTTP route handlers such as health and webhooks.
- `src/services/` - reusable service logic, including request sanitization.
- `dist/` - generated build output.

### `apps/web`

Next.js dashboard front end for the project.

Key files and folders:

- `app/` - App Router pages, layout, and global styles.
- `components/` - reusable UI components such as KPI cards.
- `tailwind.config.ts` and `postcss.config.js` - styling configuration.
- `.next/` and `tsconfig.tsbuildinfo` - generated build artifacts.

### `apps/worker`

Background worker process that consumes jobs from queues and runs processors.

Key files and folders:

- `src/index.ts` - worker entry point.
- `src/worker.ts` - worker bootstrap and orchestration.
- `src/processors/` - queue processors for integrations such as GitHub and Slack.
- `dist/` - generated build output.

### `packages/shared`

Shared TypeScript package for types, queue names, and common utilities used by multiple apps.

Key files and folders:

- `src/index.ts` - shared package export surface.
- `src/queues.ts` - queue constants and queue-related helpers.
- `src/types.ts` - shared TypeScript types.
- `dist/` - generated build output.

### `infra/postgres`

Database bootstrap assets for PostgreSQL.

- `init.sql` - schema or startup SQL executed when the database container is initialized.

### `docs`

Project documentation, including this folder guide, the code of conduct, the SRS, and the final project report.

## Root Files

- `docker-compose.yml` - local service orchestration for the full stack.
- `openapi.yaml` - API contract definition.
- `package.json` - workspace-level scripts and dependency coordination.
- `tsconfig.base.json` - shared TypeScript configuration.
- `README.md` - quick start and project overview.

## Notes

- `dist/`, `.next/`, and `tsconfig.tsbuildinfo` are generated artifacts and should not be edited manually.
- Source changes should usually happen inside `src/`, `app/`, `components/`, or `packages/shared/src/`.