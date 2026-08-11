---
title: 'Chapter 14: Contributing'
description: TDD workflow and team contribution process for Aether.
slug: working-on-aether/contributing
---

:::note[Chapter 14 · Part III — Working on Aether]
**What you'll learn:** the full contribution process, start to finish — branching, TDD, PRs, CI gates, reviews, releases. **Builds on:** [Chapter 12](/working-on-aether/developer-workflow/) and [Chapter 13](/working-on-aether/testing-strategy/), assembled into one process.
:::

This document describes the recommended Test-Driven Development (TDD) workflow and team contribution process.

1. Branching & Commits

- Branch from main for every work item: feature/<short-desc>, fix/<short-desc>, chore/<short-desc>.
- Use Conventional Commits in commit messages (type(scope): subject). Example:
  - feat(api): add webhook normalizer
  - fix(worker): prevent duplicate processing on retry
- Keep branches short-lived (prefer <7 days).

2. TDD Workflow (developer flow)

- Start with a failing unit test that describes expected behavior.
- Implement the minimal code to make the test pass.
- Refactor while keeping tests green.
- Add integration / e2e tests for cross-service behavior (worker + api + db) as appropriate.

3. Pull Request rules

- Open a PR against main with a descriptive title and summary.
- PR must:
  - include unit tests for new behavior
  - run `pnpm run typecheck` and `pnpm run test` locally
  - include screenshots or logs if UI or infra changes
- Request review from 1-2 peers.
- Address review comments and re-request review.

4. CI & Quality Gates

- CI must pass before merge: typecheck, build, unit tests, and lint.
- Maintain 80% or better coverage for core business logic (aim higher for critical services).

5. Code Reviews

- Prefer small PRs focused on a single concern.
- Reviewers should validate:
  - tests exist and are meaningful
  - no secrets in code
  - performance/memory implications for worker code
  - security review for webhook/third-party integrations

6. Releases

- Use semantic versioning for releases.
- For production: create release notes describing changes and migration steps.

7. Communication & Incident

- Triage and report incidents in the team's Slack channel.
- For DLQ or reconciliation issues, escalate to the on-call engineer.

8. Onboarding

- New contributors should run: `pnpm install` then `pnpm run dev:api` / `pnpm run dev:worker` / `pnpm run dev:web` locally and follow the README.

9. Respect & Code of Conduct

- Follow the repository CODE_OF_CONDUCT.md for interactions and reviews. Be respectful and constructive.

---

**Continue to [Chapter 15: Code of Conduct](/working-on-aether/code-of-conduct/)** — item 9 above, in full.

