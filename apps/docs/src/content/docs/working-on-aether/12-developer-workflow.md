---
title: 'Chapter 12: Developer Workflow'
description: Branching, local commands, PR checks, and troubleshooting for Aether.
slug: working-on-aether/developer-workflow
---

:::note[Chapter 12 · Part III — Working on Aether]
**What you'll learn:** the day-to-day loop — branching, local commands, PR checks — for actually shipping a change. **Builds on:** [Chapter 2](/orientation/getting-started/)'s local setup.
:::

Day-to-day contributor playbook. Pair this with [Getting Started](/orientation/getting-started/) for first-time setup.

## Daily loop

1. Pull latest `main`
2. Create a branch
3. Write or update tests first when changing behavior
4. Implement the smallest change that makes tests pass
5. Run the pre-PR checklist
6. Open a PR with clear notes (behavior change, migrations, risks)

## Branch naming

| Type | Pattern | Example |
| --- | --- | --- |
| Feature | `feature/<ticket>-short-desc` | `feature/42-webhook-normalize` |
| Fix | `fix/<ticket>-short-desc` | `fix/77-redis-reconnect` |

Prefer rebase for small branches before merge to keep history readable.

## Useful commands

```bash
# Typecheck all workspaces
npm run typecheck

# Lint
npm run lint

# Unit / integration tests
npm run test
npm run test:watch

# Full CI-style gate
npm run ci
```

Service-specific:

```bash
npm run dev:api
npm run dev:worker
npm run dev:web
```

## Pre-PR checklist

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm run test`
- [ ] Coverage for new paths (especially webhook normalize, worker processors, shared types)
- [ ] Docs updated when public behavior or contracts change
- [ ] PR description covers release notes / migration / infra impact if any

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Worker cannot reach Redis | `REDIS_URL`, Redis container status, `docker compose logs` |
| Postgres connection refused | Postgres container health, connection string, port conflicts |
| Webhook handler rejects requests | Signature secret, `X-Hub-Signature-256`, clock skew / replay window |
| Duplicate processing | Idempotency key / `X-GitHub-Delivery` uniqueness |

## Related docs

- [Testing Strategy](/working-on-aether/testing-strategy/)
- [GitHub Integration](/architecture/github-integration/)
- [Code of Conduct](/working-on-aether/code-of-conduct/)

---

**Continue to [Chapter 13: Testing Strategy](/working-on-aether/testing-strategy/)** — the checks your PR actually has to pass, in more depth.
