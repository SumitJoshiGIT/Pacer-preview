TDD & Testing Strategy — AetherIntel

Goals
- Fast unit tests to drive business logic.
- Lightweight integration tests for worker/API interaction.
- E2E acceptance tests for critical flows (indexing, webhook processing, billing).

Recommended Tools (startup profile)
- Unit tests: Vitest (fast Vite-based runner) for Node and shared packages.
- React components: @testing-library/react + Vitest + jsdom.
- API integration: Supertest + Vitest or use node's fetch + test server.
- E2E: Playwright (or Cypress) for UI flows if needed.
- Coverage: c8 or built-in Vitest coverage.

Local setup
1. Install test deps (example):
   npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom playwright supertest c8

2. Run tests:
   npm run test
   npm run test:watch

Test structure (suggested)
- apps/api/src/__tests__/*.test.ts — API unit / integration tests
- apps/worker/src/__tests__/*.test.ts — worker unit tests
- packages/shared/src/__tests__/*.test.ts — pure logic tests
- apps/web/src/**/*.test.tsx — React component tests

Example TDD cycle
1. Add failing test in the appropriate __tests__ location.
2. Run `npm run test:watch` and see the failure.
3. Implement code minimal change.
4. Run tests and iterate until green.
5. Refactor and verify tests still pass.

CI integration
- Add a GitHub Action that runs:
  - npm ci
  - npm run typecheck
  - npm run build
  - npm run test -- --coverage
- Fail if coverage drops below threshold or tests fail.

Test examples
- Unit: test sanitizer and normalizer logic.
- Worker: test job dispatching/decisions (e.g., "skip already processed commit").
- API: test webhook signature rejection/acceptance and normalization paths.

Notes
- Keep tests deterministic — mock network, GitHub API, and external vector/LLM services.
- For expensive integration tests (actual GitHub pulls), run them in a separate CI job or locally with explicit flag.

