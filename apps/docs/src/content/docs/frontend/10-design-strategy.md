---
title: 'Chapter 10: Frontend Design Strategy'
description: UI/UX direction for apps/web, synthesized from six researched products — navigation, processing-state UI, dashboard vocabulary, color system, and billing UI.
slug: frontend/design-strategy
---

:::note[Chapter 10 · Part II — Architecture]
**What you'll learn:** the researched UI/UX direction `apps/web` is built toward — navigation shape, processing-state UI, dashboard vocabulary, color system. **Builds on:** [Chapter 4](/architecture/system-design/)'s data model. Written as a pre-implementation design proposal — much of the sidebar shell, status chips, and RBAC-gated navigation it proposes has since been built; treat this as the *why* behind those choices, not a live description of every current pixel.
:::

This is a **direction, not a pixel design** — `apps/web`'s pages were deliberately bare when this was written (see [Authentication](/architecture/authentication/)'s frontend integration work); the actual visual design was intentionally deferred at that point. What follows is grounded in six real products, researched in two rounds, chosen because their core flow or their execution quality is directly relevant to Aether:

**Round 1 — shape-alike products** (GitHub-integrated, webhook/event-driven, developer-facing dashboards, org billing): [Sourcegraph](https://sourcegraph.com), [Codecov](https://about.codecov.io), [Swarmia](https://www.swarmia.com).

**Round 2 — UX exemplars** (chosen for execution quality, not just similar shape — Vercel in particular is close to a 1:1 analog of Aether's own pipeline): [Linear](https://linear.app), [Vercel](https://vercel.com), [Stripe](https://stripe.com).

Round 1's research covered mostly public marketing/docs surfaces rather than each product's actual logged-in dashboard chrome — the navigation-structure recommendations below are informed by that research but finalized against Aether's own data model (orgs → projects → repos → tasks/reports, see [System Design](/architecture/system-design/) Step 4), not copied wholesale.

## The single most important finding: async processing *is* the product

Aether's core value loop — connect a repo, wait for it to be processed, see results — is not a side detail of the UI, it's the primary surface. This is exactly Vercel's build pipeline, Codecov's coverage sync, and Sourcegraph's Code Insights progress tracking. Concretely:

- **Name states explicitly and map each to one color.** The current dashboard already documents the right state machine (`connected → indexing → indexed → live_webhook`) — keep it, and give each state a color: green = ready/live, amber = actively processing, red = error. Vercel's own deployment states (`QUEUED`, `BUILDING`, `READY`, `ERROR`, `CANCELED`, `DELETED`) are the reference shape.
- **Animate the status indicator while active, not just color it.** Vercel's status dot visibly pulses during `BUILDING`/`QUEUED` and goes static the instant it reaches a terminal state — the *animation* is what signals "this is happening right now," independent of color. Nothing in the current mock UI does this (the KPI cards and billing panel are static text).
- **Break processing into named sub-steps with individual timing**, not one opaque spinner. Aether's own schema already has the right granularity for this (`ingestion_events`, `commit_trees` — see System Design Step 5) — e.g. "cloning → parsing → embedding → graph build," each with its own duration, the way Vercel breaks a build into building → checking → assigning domains.
- **Narrate the wait in copy.** Codecov's onboarding explicitly says "it may take a few moments for your repositories to sync and appear" rather than leaving a blank screen. Aether's onboarding (documented in the current dashboard mock) should do the same between "select repos" and first real data.

## Two navigation systems, not one

- **Marketing (`/`)** — minimal top nav: logo, a few links, one CTA. This matches every marketing site researched across both rounds (Sourcegraph, Swarmia, Vercel, Stripe, Linear all keep their public top nav restrained) and roughly matches the current homepage already.
- **Authenticated app (`/dashboard/*`)** — a persistent left sidebar plus a top bar. Linear's own team calls this the "inverted L-shape" — fixed sidebar + top bar forming the app's chrome, everything else flexible content — and describes it as the pattern "every modern SaaS copies" (Notion, Slack, Discord); Vercel's dashboard uses the same shape. For Aether specifically this isn't just trend-following: the nested entity model (org → project → repo → task/report) means users need to jump between siblings — switch project, switch repo — without losing dashboard context, which is exactly what a persistent sidebar is for.

Proposed sidebar sections, gated by the existing `admin | lead | developer` RBAC roles where relevant: **Overview** (org-level KPIs) / **Projects** (list → repo detail, matching Vercel's project-list → project-detail → deployment-detail drill-down depth) / **Reports** / **Team & Roles** / **Billing** (admin-only) / **Settings** (admin-only).

## Dashboard vocabulary: cards, charts, and a concrete KPI-card anatomy

- **KPI-card anatomy, per Stripe's discipline**: one primary number (large, high-contrast), one secondary comparison metric (small), one sparkline or trend indicator — three elements, no more, per card. Cap dashboards to roughly four cards competing for attention above the fold. The current mock dashboard already has exactly four KPI cards — keep that discipline as more get added later rather than letting the row grow.
- **`recharts` is already an installed dependency and currently unused anywhere in `apps/web`.** Use it for the sparklines above and for drill-down time-series views (webhook lag over time, index-job history).
- **Reserve tables for drill-down, not the primary glanceable surface.** The existing "Webhook Processing Policies" table is the right *kind* of use (detail, not headline); KPI cards should link into a detail view rather than being dead-end static tiles, matching Vercel's project-detail depth.

## A small, disciplined color system — derive it, don't collect it

`tailwind.config.ts` currently defines four tokens (`bg`, `panel`, `accent`, `danger`) — only one semantic status color exists today. Recommended additions: `success` (green), `warning` (amber), `processing` (reuse the existing `accent` cyan rather than adding a fifth hue — it already reads as "active/highlighted"), `error` (keep `danger`).

Linear's redesign write-up is useful here even without adopting their exact tooling: they reduced theming from 98 hand-tuned variables to **three inputs — base color, accent color, contrast** — with everything else derived, which is also how they get consistent contrast variants for free. The practical takeaway for a small Tailwind config: define the semantic tokens once, and treat introducing a new ad-hoc color in a component as something to catch in review, not something to allow. Apply the existing/new tokens consistently everywhere a status is shown — repo state chips, webhook health, and the billing status text (currently "Trialing" is plain white text; it should be a colored status chip like everything else once these tokens exist).

## Billing and plans: feature-matrix and usage meters, not prose

- The homepage's current Plans section is three prose-blurb cards. Evolve toward Codecov's pattern: tier cards plus a shared feature-comparison table below them — checkmarks for boolean features, hard numbers for quantitative limits.
- The dashboard's Billing Entitlements panel already has the right raw numbers (`2/5` repos, `28/500` index jobs, `128k/500k` embeddings) but presents them as a plain text list. Convert each to an actual usage-meter progress bar against its limit — Stripe's single-purpose-small-visual-per-metric discipline.
- If Aether ever exposes API keys/tokens to users, Stripe's scoped-permission key model (explicit Read/Write/None per resource at creation time, not all-or-nothing keys) is a reusable pattern worth remembering — a future consideration, not immediate work.

## Visual restraint checklist

- No more than four or five colors doing semantic work anywhere in the product at once — a discipline shared by both Swarmia and Linear's research.
- Don't let the marketing top nav grow into a mega-menu — logo, a few links, one CTA, nothing more.
- Don't use a dense, unstyled table as a *primary* view — reserve tables for drill-down.
- Don't use a bare spinner or blank screen for anything that takes more than a couple of seconds — narrate it (Codecov) and animate a status indicator (Vercel) instead.
- Don't ask for configuration you can auto-detect. Vercel's onboarding is two screens total, with framework/build settings auto-detected rather than asked — the upper bound to aim for. Aether's existing four-step onboarding (install app → select repos → initial index → enable live webhooks) is already reasonably tight; the goal is not adding steps to it, not cutting further.

## Component inventory to build first, in order of leverage

1. **StatusChip / StatusDot** — semantic color, animates while in progress, goes static on a terminal state. Everything below depends on this existing first.
2. **KpiCard v2** — extends the existing `components/kpi-card.tsx`: primary number + secondary comparison + sparkline (`recharts`), clickable/linkable into a detail view.
3. **UsageMeter** — progress bar, current-against-limit, reuses the status-color tokens for a "near limit" warning state.
4. **Sidebar shell** for `/dashboard/*` — replaces the current single flat page; Overview / Projects / Reports / Team / Billing / Settings.
5. **PlanComparisonTable** — the feature-matrix for the homepage Plans section.

## Sources

Round 1: [sourcegraph.com](https://sourcegraph.com), [sourcegraph.com/docs/integration/github](https://sourcegraph.com/docs/integration/github), [docs.codecov.com/docs/quick-start](https://docs.codecov.com/docs/quick-start), [about.codecov.io/pricing](https://about.codecov.io/pricing/), [swarmia.com/product](https://www.swarmia.com/product/).

Round 2: [linear.app/now/how-we-redesigned-the-linear-ui](https://linear.app/now/how-we-redesigned-the-linear-ui), [vercel.com/docs/deployments/troubleshoot-a-build](https://vercel.com/docs/deployments/troubleshoot-a-build), [vercel.com/docs/deployments/logs](https://vercel.com/docs/deployments/logs), [vercel.com/docs/git/vercel-for-github](https://vercel.com/docs/git/vercel-for-github), [docs.stripe.com/keys/restricted-api-keys](https://docs.stripe.com/keys/restricted-api-keys), [artofstyleframe.com — dashboard design patterns](https://artofstyleframe.com/blog/dashboard-design-patterns-web-apps/).

## Related docs

- [System Design](/architecture/system-design/) — the data model (orgs/projects/repos/tasks/reports) this navigation structure is built against
- [Authentication](/architecture/authentication/) — the current, already-implemented frontend auth flow
- `apps/web/app/dashboard/page.tsx`, `apps/web/app/page.tsx`, `apps/web/components/kpi-card.tsx` — the current, pre-redesign implementation this strategy extends

---

**Continue to [Chapter 11: Developer Workflow](/working-on-aether/developer-workflow/)** — Part II covered what Aether *is*; Part III covers what it's like to actually work on it.
