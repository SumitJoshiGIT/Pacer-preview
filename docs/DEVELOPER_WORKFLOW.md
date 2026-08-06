Developer Workflow — AetherIntel

This document pairs with CONTRIBUTING.md and defines commands, git flow, and local-first testing guidance for the team.

1. Local setup

- Install dependencies: `npm ci`
- Start infra (dev): `docker compose up --build`
- Start services in separate terminals:
  - `npm run dev:api`
  - `npm run dev:worker`
  - `npm run dev:web`

2. Test-driven development

- Run tests in watch mode: `npm run test:watch`
- For API integration tests that need DB, start docker compose and use test database connection.

3. Branching

- Feature branches: `feature/<ticket-id>-short-desc`
- Fix branches: `fix/<ticket-id>-short-desc`
- Rebase small changes before merge to reduce conflicts.

4. Pre-PR checklist

- `npm run typecheck`
- `npm run lint`
- `npm run test`
- Ensure coverage for new code
- Add or update docs when behavior changes

5. Release notes

- Use PR templates to provide release notes, migration steps, and any infra impacts.

6. Troubleshooting

- If worker fails to connect to Redis: ensure REDIS_URL is correct and docker container running.
- If Postgres connection refused: check docker compose logs for postgres.
