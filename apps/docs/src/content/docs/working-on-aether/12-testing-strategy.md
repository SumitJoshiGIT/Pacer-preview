---
title: 'Chapter 12: Testing Strategy'
description: TDD workflow, test layout, tooling, and CI expectations for Aether.
slug: working-on-aether/testing-strategy
---

:::note[Chapter 12 · Part III — Working on Aether]
**What you'll learn:** what to test, where tests live, and what CI actually enforces before a PR can merge. **Builds on:** [Chapter 11](/working-on-aether/developer-workflow/)'s PR checks, which this chapter explains in depth.
:::

Write tests that catch real regressions fast. Prefer deterministic unit tests close to business logic; keep expensive GitHub/LLM calls out of the default suite.

## Goals

- Fast unit tests for parsers, normalizers, and domain rules
- Focused integration tests for API ↔ queue ↔ worker boundaries
- E2E only for critical paths (indexing, webhook processing, billing gates)

## Tooling

| Layer | Tooling |
| --- | --- |
| Unit / shared | Vitest |
| React | `@testing-library/react` + Vitest + jsdom |
| API | Supertest or fetch against a test server |
| E2E | Playwright (optional) |
| Coverage | Vitest coverage / c8 |

Root scripts:

```bash
pnpm run test
pnpm run test:watch
pnpm run test:unit
```

## Where tests live

```text
apps/api/src/__tests__/          # API unit + integration
apps/worker/src/__tests__/       # worker processors + routing
packages/shared/src/__tests__/   # pure shared logic
apps/web/src/**/*.test.tsx       # UI components
```

## TDD cycle

1. Add a failing test next to the code under change
2. Run `pnpm run test:watch` and confirm the failure
3. Implement the minimal fix
4. Refactor once green
5. Keep external services mocked (GitHub, Slack, embedding APIs)

## What to test first

| Area | Examples |
| --- | --- |
| API | Webhook signature reject/accept, event normalization |
| Worker | Skip already-processed commits, route by event type |
| Shared | Queue names, shared types, sanitizers |
| Web | Critical dashboard states (indexing, error, live webhook) |

## CI expectations

CI should fail the PR when any of these fail:

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm run test -- --coverage
```

Keep heavy “live GitHub” integration tests behind an explicit flag or a separate workflow job.

## Related docs

- [Developer Workflow](/working-on-aether/developer-workflow/)
- [GitHub Integration](/architecture/github-integration/)

---

**Continue to [Chapter 13: Contributing](/working-on-aether/contributing/)** — how the tests above fit into the actual TDD workflow this project expects.
