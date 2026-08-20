---
title: 'Chapter 17: Interview Prep'
description: A full system-design-interview rehearsal on Aether itself — the pitch, requirements framework, back-of-envelope estimation, architecture walkthrough, deep dives, trade-off defenses, real bug war stories, an idealized at-scale redesign, and a Q&A bank.
slug: interview-prep/interview-prep
---

:::note[Chapter 17 · Part V — Interview Prep]
**What you'll learn:** how to talk about Aether in a system-design or behavioral interview — the pitch, a live-elicited requirements pass, a fully worked back-of-envelope estimate, a whiteboard-narration script for the architecture, three deep dives, a trade-off defense bank, real bug war stories in STAR format, the idealized ground-up redesign for the "now scale this 1000x" follow-up, and a rapid-fire Q&A bank. **Builds on:** every chapter in Part II — this one doesn't introduce new architecture, it teaches you to *narrate* what Chapters 4–10 and 16 already built. Deliberately long, like [Chapter 4](/architecture/system-design/) — it's written to be rehearsed, not skimmed once.
:::

Every claim in this chapter is checkable against real code, not invented for the interview — that's the whole point of using a system you actually built as your prep material instead of a textbook example. Where the numbers are estimates (Step 3), the assumptions are stated explicitly so you can defend them out loud, the way an interviewer expects. Where something in the original design was never built, this chapter says so directly (Step 10) — "I know exactly where the gap is and why" is a stronger answer than pretending the gap doesn't exist.

## Step 0 — How to use this chapter

Standard system-design interviews follow a shape: **pitch → requirements → estimate → high-level design → deep dive → trade-offs → failure modes → scale further → (sometimes) redesign for extreme scale**. This chapter has one section per stage, applied to Aether specifically. Read it once end to end, then use Step 9's Q&A bank for spaced-repetition-style rehearsal — the goal isn't to memorize this document, it's to be able to reconstruct any section of it from the real architecture (which you can, because you can re-read Chapters 4–10 any time).

## Step 1 — The 30-second pitch

> Aether is a codebase intelligence platform for engineering leads. It turns a GitHub repo's commit history, PRs, issues, and review comments into one queryable graph — who owns what, where technical debt is concentrated, what breaks if you touch a given module — plus a RAG chatbot that answers "why does X do Y" with citations back to the actual commit or discussion. The two hard problems are: keeping that graph current under real webhook traffic without ever losing an event, and answering questions fast and cheaply across five interchangeable LLM providers instead of being locked into one.

If asked to go longer (90 seconds): add that it's explicitly *not* a generic dev-productivity leaderboard — [Chapter 16](/architecture/collaboration-and-impact-analytics/)'s NFR-4.1 is a direct response to research showing 66% of developers distrust productivity metrics, so every score the product surfaces is componentized and traceable, never a single opaque number, and never ranked across people. That one framing choice ("explainable, not a leaderboard") is worth stating unprompted — it signals you understand the difference between a metric being *computable* and a metric being *trustworthy*.

## Step 2 — Requirements, elicited live

If the interviewer opens with "design a codebase intelligence platform for engineering leaders" cold, this is the clarifying-question pass that would arrive at Aether's actual requirements ([Chapter 1](/orientation/what-aether-is/)):

| Ambiguity | Clarifying question | What Aether actually decided |
| --- | --- | --- |
| Scope of "intelligence" | Static analysis only, or does it need to answer free-text questions? | Both — a structural graph (FR-2/FR-3) *and* a RAG chatbot (FR-4) |
| Real-time vs. batch | Does the graph need to be live, or is nightly-batch acceptable? | Near-real-time via webhooks (FR-1.1, NFR-1.3: ~500 webhooks/min) — a lead asking "who touched this file last week" can't wait for a nightly job |
| Multi-tenant or single-org? | One company's repos, or a hosted product serving many orgs? | Multi-tenant (NFR-2.2) — this is the decision that makes RBAC (Chapter 7) and tenant isolation (Step 6 below) load-bearing instead of optional |
| Individual metrics — allowed? | Can this rank individual developers? | **Explicitly no** — NFR-4.1, see Step 1 |
| LLM vendor lock-in — a concern? | Single provider, or does cost/vendor risk matter? | Multi-provider by design (Chapter 9) — a direct response to a cost concern, not speculative flexibility |

Splitting FR from NFR out loud, briefly: functional requirements are ingestion (FR-1), the graph model (FR-2), dashboard views (FR-3), the bot (FR-4), and collaboration/impact (FR-5); non-functional requirements are the ones that actually drive architecture — latency budgets (NFR-1.1/1.2), throughput (NFR-1.3), tenant isolation (NFR-2.x), and the LLM failure contract (NFR-3.2). In an interview, naming the NFRs first signals you know they're what constrains the design, not the feature list.

## Step 3 — Back-of-envelope estimation

This is the section interviewers actually grade closely. The method matters more than the final number: **state an assumption, do the arithmetic out loud, sanity-check the result, and name the caveat.** Below is that method run against Aether's real numbers.

### 3.1 — Webhook throughput

NFR-1.3 targets **~500 webhooks/min sustained**. Convert to per-second first, since that's the unit capacity planning actually uses:

```
500 / 60 ≈ 8.3 webhooks/sec sustained
```

Interviews expect you to reason about peak, not just average — a standard rule of thumb is peak = 3–5× sustained for bursty traffic (a large team merging a stack of PRs at once):

```
8.3 × 3 to 8.3 × 5 ≈ 25–42 webhooks/sec peak
```

That's the number the ingestion path (`webhook/` controller → `INGESTION_QUEUE` → BullMQ workers) has to absorb without dropping anything — which is exactly why it's a queue-backed design and not a synchronous write: the webhook handler's only job is verify-signature-and-enqueue (§8's `webhook/` module, [Chapter 4](/architecture/system-design/#step-8--ingestion-pipeline)), so 42/sec of `queue.add()` calls is trivial for Redis; the actual graph-write work happens asynchronously at whatever rate the worker pool can sustain.

### 3.2 — Storage growth (vectors)

State the assumptions first, explicitly:

```
Assume: 200 orgs · 5 repos/org avg · 8,000 embeddable units/repo
        (files + symbols + PRs + issues + review comments, per Chapter 9 §1's
        "thousands of files/symbols/PRs/issues" for a mid-sized repo's initial index)
```

Each vector is `VECTOR(1024)` — 1024 × 4-byte floats = 4,096 bytes raw per embedding. The `ivfflat` index roughly doubles that in practice (index structure ≈ table size, as a working rule of thumb), so budget **~8KB per embedding row, all-in**:

```
8,000 units/repo × 8KB           = 64MB/repo
64MB × 5 repos/org               = 320MB/org
320MB × 200 orgs                 = 64GB steady-state vector storage
```

Sanity check: that's a large-but-entirely-manageable Postgres instance, not a "you need a distributed vector database" number — which is itself the interview point (Step 6 defends this choice directly). The caveat worth stating out loud: this is initial-index storage; ongoing growth per new commit/PR/comment is small per event (Chapter 9 §8), so the curve is front-loaded, not linear-forever.

### 3.3 — LLM cost per query, and where the "it's basically free" assumption breaks

Chapter 9's own cost estimate ($8) was written at **demo scale** — "a handful of connected repos, single-digit demo users" — and concluded the free tier likely covers everything. Re-running the same arithmetic at the 200-org scale from 3.2 shows exactly where that assumption stops holding, which is itself a good thing to know to say in an interview: *your own docs' assumptions have a scale ceiling, and you know where it is.*

Bot Q&A, at the default `gemini-3.1-flash-lite` ($0.25/$1.50 per MTok in/out), assuming a typical RAG turn of ~3,000 input tokens (merged context + question) and ~300 output tokens:

```
(3,000 / 1,000,000) × $0.25  = $0.00075
(300   / 1,000,000) × $1.50  = $0.00045
                                --------
                                $0.0012 / query
```

At 200 orgs × ~50 queries/day/org average = 10,000 queries/day:

```
10,000 × $0.0012 = $12/day ≈ $360/month
```

Real money, but nowhere near infrastructure-defining — and switching `RETRIEVAL_PROVIDER=openai` (`gpt-5-nano`, $0.05/$0.40) would cut it further, at the cost of Gemini's free tier. This is the concrete number behind Chapter 9's multi-provider design being a real cost lever, not a nice-to-have.

Embeddings tell a sharper story. Voyage's 200M free tokens is an **account-level, one-time** grant — not per-org. Initial indexing at 3.2's scale, assuming ~500 tokens/embeddable unit:

```
8,000 units/repo × 500 tokens = 4M tokens/repo
4M × 5 repos × 200 orgs       = 4,000,000,000 tokens (4B)
```

That's **20× past the 200M free allowance**. At $0.18/1M tokens:

```
4,000,000,000 / 1,000,000 × $0.18 ≈ $720 one-time indexing cost
```

The honest interview answer: "at a handful of demo repos, this is free; at 200 real orgs, the one-time indexing bill is roughly $720, plus small incremental costs per new commit — worth knowing exactly where that line is rather than assuming 'the docs said it's free' still holds at scale."

### 3.4 — A caveat worth volunteering: `ivfflat` doesn't scale for free either

`ivfflat` (pgvector's current index type here) needs its `lists` parameter re-tuned as the table grows, and recall quality degrades if it isn't — a known, well-documented pgvector limitation, not something specific to this design. At the tens-of-millions-of-vectors scale (nowhere near today, but a fair "how would this scale 10x further" follow-up), the standard answer is migrating to `HNSW` (better recall/query-speed trade-off, no retraining needed as data grows) or partitioning the index per-org, since queries are always scoped to one org's data anyway (tenant isolation makes per-tenant partitioning a natural, not just possible, next step — see Step 11).

## Step 4 — High-level design, narrated

This is the "draw the boxes on the whiteboard" pass — the actual diagram is [Chapter 4 Step 2](/architecture/system-design/#step-2--container-view); what follows is the spoken narration to go with it, hot-path first:

1. **Client → API.** `apps/web` (dashboard) or the bot call `apps/api` over REST with a bearer JWT, verified against Better Auth's JWKS endpoint ([Chapter 5](/architecture/authentication/)) — no session lookup on every request, just a signature check.
2. **The two request shapes split immediately.** Ordinary CRUD (projects, tasks, orgs) is synchronous: `PermissionsGuard` resolves the caller's effective permission set ([Chapter 7](/architecture/roles-and-permissions/)), then a normal Postgres read/write. Anything that touches an LLM (`POST /query`, chat messages) is also synchronous end-to-end from the caller's point of view, but *streamed* — Server-Sent Events, not a blocking JSON response, because NFR-1.2's 1.2s-to-first-token budget can't survive a full non-streaming round trip.
3. **GitHub webhooks are the one genuinely async path.** `POST /github/webhook` does exactly two things — verify the HMAC signature, enqueue onto BullMQ (`INGESTION_QUEUE`) — and returns `200` immediately. Everything downstream of that (graph writes, embedding generation) happens in `apps/worker`, decoupled from GitHub's own webhook-timeout tolerance.
4. **The worker writes to one Postgres instance for everything** — control-plane tables, the code graph (`commit_trees`/`tree_nodes`/`dependency_edges`), and the `embeddings` vector column all live in the same database, deliberately (Step 6 defends this against a dedicated vector DB).
5. **Back to the client**: dashboard reads hit indexed graph queries directly; bot/chat questions run hybrid retrieval (pgvector similarity + graph traversal, merged and ranked) and stream a cited answer back — or, on LLM failure, degrade to the raw retrieved context instead of erroring (NFR-3.2, deep-dived in Step 5.1).

## Step 5 — Three deep dives

Real interviews pick 2–3 components and go deep. These are the three worth being ready to draw on a whiteboard from memory.

### 5.1 — RAG retrieval and the NFR-3.2 fallback contract

Full design: [Chapter 9](/architecture/vector-search-and-llm/). The one mechanism worth reproducing exactly:

```ts
async function runWithFallback<T>(
  fn: () => Promise<T>,
  isProviderError: (err: unknown) => boolean
): Promise<FallbackResult<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    if (isProviderError(err)) return { ok: false, reason: "llm_unavailable" };
    throw err; // anything else is a real bug, not a degrade-gracefully case
  }
}
```

Every provider client (Claude/Gemini/OpenAI/DeepSeek/Ollama) calls this with its own SDK's error-base-class check. The design decision worth explaining, not just the code: **a caught provider error becomes a discriminated `{ok: false}`, not a thrown exception** — so `RetrievalService.synthesize()`'s caller gets the raw retrieved context back instead of a `500`. Webhooks are never dropped to protect *this* path either — they degrade to a dead-letter queue instead (5.3); the LLM path degrades to graph-only results, never a failed request. Two different failure philosophies for two different data criticalities, applied consistently.

### 5.2 — RBAC: how `getEffectivePermissions` actually resolves

Full design: [Chapter 7](/architecture/roles-and-permissions/). The core property: effective permissions are a **union**, never an override, across every applicable role a user holds — org role (the floor, always included) + any assigned custom role at org/project/team scope. This is worth narrating with its own bug story, because "union, not override" wasn't the first version:

`getEffectivePermissions` originally resolved `membership.role_id ?? resolveSystemRoleId(...)` — an either/or. Assigning a custom `role_id` to an org admin **fully replaced** their legacy-role permissions instead of adding to them; an admin who got assigned an empty-permission custom role was locked out of their own org, including the Roles tab needed to undo it. Fixed by always resolving the legacy role's permissions as an unconditional floor and unioning any assigned custom role's permissions on top — the same additive pattern project/team scope already used, applied consistently to org scope too.

A second, more recent bug in the same subsystem: system roles (admin/lead/developer) are lazily self-seeded per org — no migration script, they come into existence the first time anything asks for them (matching this codebase's "no migration framework" constraint, see Step 6). But the original seeding logic only granted permissions to *newly created* roles — an org whose admin role already existed before a new permission got added to the catalog never received it. Fixed by diffing each existing system role's granted-key set against the current catalog on every check and topping up whatever's missing, kept to a single query in the common already-synced case since `getEffectivePermissions` runs on every guarded request. Full story in Step 8.

### 5.3 — Ingestion idempotency and the dead-letter queue

Full design: [Chapter 10](/architecture/worker-architecture/). Two mechanisms worth being able to draw:

**Claim-then-transition, split across two services.** `apps/api`'s webhook handler does the actual claim — `INSERT ... ON CONFLICT (delivery_id) DO UPDATE ... WHERE status <> 'done' RETURNING` — before ever enqueuing. `apps/worker`'s `PostgresIdempotencyStore` only *reads* (`hasProcessed`) and *transitions to done* (`markProcessed`); it never inserts. A duplicate GitHub delivery (their retry, not yours) is a no-op at the worker, cheaply, without re-running any graph writes.

**Delete-then-insert as a determinism trick, not a shortcut.** `GraphStore.upsertTreeNodes` doesn't have a natural `ON CONFLICT` target (`node_hash` is indexed, not unique), so it replaces a whole commit's node set inside one transaction: `BEGIN; DELETE FROM tree_nodes WHERE commit_tree_id = $1; INSERT ...; COMMIT`. Because a commit's node set is fully deterministic from the same inputs, a BullMQ retry converges to the same final rows a first attempt would — the delete isn't destructive, it's what makes the whole operation idempotent under retry without needing a more complex conditional-upsert per node.

**On exhausted retries**: BullMQ's bounded backoff runs out → the job is pushed onto a dead-letter queue (`ingestion-events-dlq`) rather than retried forever or silently dropped — a human/ops action point, not a black hole.

## Step 6 — Trade-off defense bank

The "why not X" table — the questions that follow any design walkthrough:

| Decision | Alternative | Why this, not that | When I'd switch |
| --- | --- | --- | --- |
| Postgres + pgvector, one database | A dedicated vector DB (Pinecone, Weaviate) | Graph writes (`tree_nodes`) and embedding writes commit in the *same transaction* today — splitting them across two systems means either dual-write consistency problems or giving up transactional graph+vector writes entirely, for a project at a scale (Step 3.2: ~64GB) Postgres handles natively | Past tens of millions of vectors where `ivfflat`'s recall degrades meaningfully even with `HNSW` and per-org partitioning (Step 3.4) — i.e. a scale this hasn't approached |
| BullMQ + Redis | Managed queue (SQS, Kafka) | Redis is already in the stack for nothing else; `docker-compose.yml`-only dev/deploy story (NFR-3.1) with no managed-service dependency to stand up | Multi-region active-active ingestion, or throughput genuinely beyond single-Redis-instance capacity — not this project's regime |
| NestJS | Fastify, plain Express | "The larger, already-structured codebase" ([Chapter 4](/architecture/system-design/#step-0--platform-decisions)) — extending an existing structured module system beats standing up a second HTTP service from scratch | Never, at this project's scope — this is a codebase-reality decision, not a raw-throughput one |
| Multi-provider LLM dispatch | Single vendor (Claude only) | Direct response to a real cost concern — a `claude-haiku-4-5` call costs ~4–20× the cheaper options per token ([Chapter 9](/architecture/vector-search-and-llm/#step-2--generation-provider)); Q&A is the *frequent* path, so its per-token cost compounds | Would still keep the dispatcher — it's a strict cost/quality lever, not a decision that ever reverses |
| App-layer tenant isolation (`org_id` filtering + `PermissionsGuard`) | Postgres Row-Level Security | **Honest gap, not a defended choice** — NFR-2.1 specifies RLS, it was never built. See Step 10. | Should have been built alongside the initial schema, not retrofitted — the standard advice, and the one this project didn't follow |
| No migration framework — lazy self-seeding | Prisma Migrate / Flyway | Every schema addition this project made landed the same way: `init.sql` (fresh-volume only) + a manual `ALTER` against the live dev container. Fast for a solo/small-team build; the direct cause of the schema-drift bug in Step 8 | The moment more than one person needs to apply schema changes independently — a real migration tool becomes non-optional at that point, not a nice-to-have |

## Step 7 — Failure modes

| Failure | What happens | Where it's enforced |
| --- | --- | --- |
| Invalid/missing webhook signature | `401`, request rejected before any write | `GithubWebhookController.webhook()` — `verifySignature()` checked before body is even parsed |
| Duplicate webhook delivery | No-op, no re-processing | `ingestion_idempotency` claim + `PostgresIdempotencyStore.hasProcessed` (5.3) |
| Worker crashes mid-job | BullMQ redelivers; retried job re-converges via delete-then-insert (5.3); exhausted retries → DLQ | `worker.ts`'s job handler + `ingestion-events-dlq` |
| LLM provider down / no key configured | Streams the raw retrieved context instead of erroring (NFR-3.2) | `runWithFallback()`, shared by every provider client (5.1) |
| Self-hosted Ollama unreachable (BYOM) | Same NFR-3.2 fallback, verified live against an intentionally-wrong `baseUrl` | `ollama-client.ts`'s `OllamaError` wraps fetch failures/non-ok responses into the same fallback contract |
| Cross-site cookie loss (deployed OAuth) | Would silently break every login on a split-domain deploy | Solved structurally, not patched — see Step 8's war story #3 |

## Step 8 — "Tell me about a bug you fixed" — four real stories

Pick one based on what the question is really asking — schema/data integrity, graceful degradation, or a deep, multi-layered production investigation.

**1. Embeddings schema drift** (data integrity). *Situation:* first-ever live insert into `embeddings` failed — `expected 1536 dimensions, not 1024` — despite `init.sql` correctly declaring `VECTOR(1024)`. *Task:* find why the schema-as-declared and the schema-as-running disagreed. *Action:* traced it to this project's core constraint — `init.sql` only runs on a fresh volume, so a live dev container created earlier (when the column was still sized for an OpenAI-shaped 1536-dim embedding) never got the matching manual `ALTER TABLE` when the design moved to Voyage's 1024-dim model. *Result:* fixed with `DROP INDEX` → `ALTER COLUMN TYPE VECTOR(1024)` → `CREATE INDEX` (`ivfflat` can't alter in place); flagged the class of bug — drift with no detection mechanism — as an open gap, not just this one instance.

**2. The NFR-3.2 fallback had its own untested failure mode** (graceful degradation). *Situation:* the retrieval endpoint should degrade cleanly per NFR-3.2 when no LLM key is configured, but instead threw a raw, unhandled error. *Task:* find why the fallback contract itself failed. *Action:* traced it to `getGeminiClient()` throwing *before* the SDK's error class (`ApiErrorCtor`) is ever assigned — that assignment only happens after a dynamic import that never runs on the missing-key path — so the `instanceof` check `runWithFallback` relies on was comparing against `undefined` and re-throwing. *Result:* identified as a shared bug shape across all four original provider clients (fixed for Ollama by design when it was added, since its own error class doesn't depend on a lazy SDK import); the meta-lesson is that a fallback path deserves its own failure-mode testing, not just the happy path.

**3. Cross-site cookies broke OAuth login only after deploying** (deep production investigation). *Situation:* GitHub/Google login worked flawlessly in local dev, then failed with `state_mismatch` the moment `apps/web` (Vercel) and `apps/api` (Render) were deployed to genuinely different domains. *Task:* find the real root cause without just patching the visible symptom. *Action:* peeled three layers — (a) `SameSite=Lax` cookies aren't sent cross-site, fixed with `SameSite=None; Secure`, bug persisted; (b) considered disabling the OAuth state-cookie check entirely (Better Auth also stores state server-side) but reverted after recognizing it reopens a real login-CSRF vector — an attacker could capture a `code`+`state` pair and get a victim to complete it; (c) found the actual structural cause: `apps/web`'s middleware read a session cookie scoped to `apps/api`'s domain, which a browser will never send cross-domain, full stop, independent of any cookie attribute. *Result:* rather than patching each cookie site-by-site, proxied all of Better Auth's routes through `apps/web`'s own origin (Next.js rewrites), making every cookie first-party and eliminating the whole bug class at once instead of chasing it cookie by cookie.

**4. A lazily-seeded RBAC catalog didn't reach existing orgs** (found live, during this feature's own end-to-end verification — see 5.2). *Situation:* after adding two new permissions to the catalog for a new feature, that feature's own settings UI didn't render for an org's admin, despite the catalog listing the permission for admin. *Task:* determine why an admin lacked a permission the code said they should have. *Action:* found that system-role seeding only ever granted permissions to *newly created* roles — any org whose roles were seeded before the catalog grew never got the new grants retroactively. *Result:* reworked the seeding check to diff each existing role's granted keys against the current catalog on every permission check and top up what's missing, kept to a single query in the common no-op case since it runs on the request hot path; added a regression test deriving its fixture from the real catalog so it can't silently go stale as the catalog grows further.

## Step 9 — Rapid-fire Q&A bank

| Question | Model answer |
| --- | --- |
| Why is retrieval hybrid (vector + graph), not vector-only? | Vector search alone answers "what's semantically similar," not "what depends on this." Structural questions (blast radius, ownership) need graph traversal; free-text questions need vector similarity — merging both into one ranked context is what makes the bot answer "why does X do Y" instead of just listing similar-looking chunks |
| Why does bot Q&A stream but docs generation doesn't? | Different latency budgets: NFR-1.2 gives the bot 1.2s to first token — a blocking call cannot meet that regardless of model. Docs generation is an async worker job with a human reviewer downstream — no latency budget at all, so non-streaming, high-effort, and the most expensive model in the stack is the deliberate choice there |
| How is tenant isolation actually enforced, given there's no RLS? | Every tenant-scoped query filters by `org_id` explicitly at the service layer, and `PermissionsGuard` resolves which org a route targets before any query runs — real, working isolation, just enforced in application code, not the database. This is an honest gap against NFR-2.1's original RLS requirement (Step 10) |
| What happens if two webhook deliveries for the same event race? | The claim (`INSERT ... ON CONFLICT ... WHERE status <> 'done'`) is atomic at the database level — only one delivery successfully claims `processing`; the other's insert is a no-op. Worker-side idempotency checks `status = 'done'` before doing any graph write |
| How would you scale ingestion 10×? | Worker replicas with per-repo concurrency caps (already in the deployment topology) — BullMQ's queue naturally load-balances across replicas; the interesting constraint becomes per-repo write ordering (a repo's commits must apply in order), which per-repo concurrency limits protect without needing a single global lock |
| Why multi-provider LLM dispatch instead of one strong model everywhere? | Real per-token cost differences of 4–20× between providers for a high-frequency path (Step 3.3) — a single-vendor default would either overpay on every Q&A call or force a worse model everywhere just to control cost. Splitting cheap-and-frequent (Q&A) from strong-and-rare (docs gen) lets each path pick its own point on the cost/quality curve |
| What's the actual failure contract when an LLM is down? | `{ok: false, reason: "llm_unavailable"}`, never a thrown exception past the client boundary — the caller returns the raw retrieved context, unsynthesized, instead of a `500` (Step 5.1) |
| Why Postgres for both the graph and the vectors, not two databases? | Same-transaction consistency: a commit's graph nodes and its embeddings are written together; splitting stores means either dual-write inconsistency risk or giving up that transactional guarantee, for a workload that fits comfortably in one Postgres instance at this project's real scale (Step 3.2) |
| How do you know the idempotency store is actually correct? | It's independently unit-testable *because* it's DB-injected, not because of any live-webhook path — `GraphStore`/`PostgresIdempotencyStore`/`RepositoryResolver` all take an injected `Pool`, so the whole pipeline is testable by constructing an `IngestionJob` by hand and mocking Postgres, without needing a real GitHub webhook to exercise it ([Chapter 10](/architecture/worker-architecture/#testing-this-without-a-live-webhook)) |
| What would you change if you rebuilt this from scratch? | RLS from the start, not app-layer-only isolation (Step 10); a real migration tool from the first schema change, not lazy self-seeding — both are things this project's own bug history (Step 8) demonstrates the cost of skipping |

## Step 10 — Known gaps, stated honestly

The strongest version of "what would you do differently" is naming gaps unprompted, with the reason they exist:

| Gap | Spec said | What's actually built | Why the gap exists |
| --- | --- | --- | --- |
| Row-Level Security | NFR-2.1: RBAC "with RLS" | App-layer `org_id` filtering + `PermissionsGuard` only | RLS retrofitted onto a populated schema is riskier than starting with it — this project never reached the "starting with it" point before other work took priority |
| Schema migrations | (implicit — any production system) | Lazy self-seeding + manual `ALTER` against the live dev container, per table, per change | No migration framework was ever introduced; directly caused the schema-drift bug (Step 8 #1) |
| Slack/Discord bot | FR-1.2/FR-4.1 extended to chat platforms | Slack Q&A bot is real and working (OAuth install, HMAC-verified webhook, identity linking); Discord and the original "strip PII from ingested channel messages" design are still stubs | Scoped down mid-project to Slack-only, on an explicit "out of scope here" call — see [Chapter 8](/architecture/github-integration/) |
| Per-tenant BYOM | Not originally scoped at all | Fully built — per-org provider config, Ollama support, encrypted credential storage | This is the rare case of a gap that got *closed* mid-project, worth mentioning as evidence of iterative scoping, not just gaps that remain open |

## Step 11 — Scaling this further

Forward-looking answers for "how would this handle 10×/100× the load," building on [Chapter 4 Step 16/17](/architecture/system-design/#step-16--gaps-and-build-order)'s own gap list plus this chapter's own findings:

- **Vector index**: migrate `ivfflat` → `HNSW`, or partition per-org — every query is already org-scoped, so per-tenant partitioning is a natural fit, not a bolt-on (Step 3.4)
- **Tenant isolation**: add real RLS policies (`org_id` compared to a session GUC) as defense-in-depth under the existing app-layer checks, not a replacement for them
- **Schema changes**: adopt a real migration tool (Prisma Migrate or Flyway) before the next person other than the original author needs to apply one independently
- **Worker throughput**: horizontal worker replicas with per-repo concurrency caps (already in the deployment topology, [Chapter 4 Step 12](/architecture/system-design/#step-12--deployment-topology)) — the interesting constraint is per-repo commit ordering, not raw parallelism
- **Read-heavy dashboard queries**: a caching layer (Redis, already in the stack) in front of the most-repeated graph reads (ownership, blast-radius) before reaching for read replicas
- **LLM cost at scale**: Step 3.3's math is the concrete trigger for revisiting provider defaults or negotiating a paid embeddings tier — not a hypothetical, a specific dollar figure to re-check against real usage

## Step 12 — The idealized design, if scale were the only constraint

This is the answer to system design interviews' classic escalation: *"now assume this needs to run at 1000x today's scale — redesign it."* Say the framing below out loud before drawing a single new box — it's as much a part of the answer as the architecture itself:

> The design in Steps 4–7 is already right-sized for its real requirements — Step 3's numbers show it comfortably handles 200 orgs / ~64GB of vectors / ~$360/month in LLM spend on a single Postgres instance and a handful of worker replicas. This section is the answer to a hypothetical *1000x further* than that, not an admission the real design is wrong. Jumping straight to "I'd use Kafka and twelve microservices" without first establishing *why* the simpler design was correct at the actual scale is exactly the kind of over-engineering interviewers are listening for — the skill being tested here is knowing *when* each piece of added complexity earns its cost, not being able to name distributed-systems buzzwords.

### 12.1 — Redefining "scale" for this exercise

State the new assumptions explicitly, the same discipline as Step 3: **200,000 orgs** (1000x Step 3.2's 200), tens of millions of repos, **~25,000–42,000 webhooks/sec peak** (1000x Step 3.1's 25–42/sec), billions of embedding rows. Every change below is a direct response to one of these numbers, not a default "how big systems are built" template.

```mermaid
flowchart TB
  subgraph ingress [Ingestion — partitioned, not single-queue]
    WHG[Webhook gateway<br/>stateless, autoscaled, verify+produce only]
    BUS[(Event bus, e.g. Kafka<br/>partitioned by repo_id)]
  end

  subgraph workers [Worker fleet]
    WRK[Autoscaled on consumer lag<br/>per-partition ordering preserved]
  end

  subgraph storage [Purpose-split storage]
    CP[(Control plane<br/>sharded OLTP, by org_id)]
    GR[(Graph store<br/>sharded by repo_id)]
    VEC[(Vector store<br/>HNSW, partitioned by org_id)]
  end

  subgraph serve [Serving — resource-isolated]
    API[Control-plane API<br/>fast, latency-sensitive]
    RET[Retrieval/synthesis service<br/>own autoscaling on concurrent streams]
    CACHE[(Cache — hot graph reads)]
  end

  WHG --> BUS --> WRK
  WRK --> CP
  WRK --> GR
  WRK --> VEC
  API --> CP
  API --> CACHE
  RET --> GR
  RET --> VEC
  RET --> CACHE
```

### 12.2 — Ingestion: from a single queue to a partitioned event bus

**Problem at this scale:** one Redis instance backing BullMQ is both a throughput ceiling and a single point of failure, and gives no isolation between tenants — one very active org's burst can starve everyone else's jobs (a noisy-neighbor problem the current design doesn't need to solve at 200 orgs).

**Ideal:** a partitioned event bus (Kafka/Pulsar), partitioned by `repository_id`. Partitioning by repo — not randomly — is the load-bearing choice: it preserves per-repo ordering, which is exactly what makes the delete-then-insert idempotency trick in [Chapter 10](/architecture/worker-architecture/) still correct at this scale (a commit's node-replacement has to apply in the order its events arrived). The webhook gateway itself barely changes shape — it's still "verify signature, produce, ack immediately" — it just becomes a stateless, horizontally autoscaled fleet behind a load balancer instead of one process, and the worker fleet autoscales on consumer lag per partition instead of a fixed replica count.

### 12.3 — Storage: splitting one Postgres into purpose-built stores

**Problem:** one Postgres instance serving control-plane OLTP, the graph, and vectors together becomes a shared blast radius — a heavy vector query or a bad migration can degrade billing lookups, which is a much bigger deal at 200,000 tenants than at 200.

**Ideal split, three stores instead of one:**

| Store | Shape | Shard/partition key |
| --- | --- | --- |
| Control plane (orgs, users, billing, RBAC) | Horizontally-shardable OLTP (Postgres+Citus, or CockroachDB/Spanner-class) | `org_id` — every query is already tenant-scoped, so this is a natural fit, not a bolt-on |
| Graph store | Sharded Postgres by `repo_id`, or a dedicated graph DB (Neo4j) only if traversal patterns genuinely outgrow bounded-depth recursive CTEs | `repository_id` |
| Vector store | Dedicated vector database, HNSW instead of `ivfflat`, partitioned per org | `org_id` — same reasoning as Step 3.4 |

The deciding factor for the graph store specifically is worth stating out loud: blast-radius and ownership queries today are *bounded-depth* traversals, not arbitrary graph algorithms — a sharded relational store handles that fine. A dedicated graph database only earns its cost if traversal depth or query complexity grows past what recursive CTEs handle well, which isn't demonstrated by anything in this system today.

**Why split at all, tied back to Step 6's own defended trade-off:** the single-Postgres choice there was justified specifically by *"graph writes and embedding writes commit in the same transaction"*. At 1000x scale, that same cross-shard transaction becomes a distributed-transaction problem regardless of whether the tables are colocated — so the benefit that justified colocating them stops paying for itself, and Step 6's own "when I'd switch" column is exactly this trigger.

### 12.4 — Retrieval as its own scaled service

**Problem:** LLM-bound requests have wildly variable latency (a slow provider, a long context) and share a process pool with fast, latency-sensitive CRUD requests today. A burst of slow synthesis calls can starve unrelated org/project reads that have nothing to do with the bot.

**Ideal:** split retrieval/synthesis into its own service, same API gateway in front, but resource-isolated and autoscaled on concurrent streams rather than request count — the control plane and the LLM-heavy path stop competing for the same CPU/memory pool.

### 12.5 — Multi-region and tenant data residency

**Problem:** a single-region deployment is one blast radius, and ignores data-sovereignty requirements entirely — which matters more the more real enterprise tenants a product has.

**Ideal:** control-plane metadata (who belongs to which org) replicated globally for fast auth checks everywhere; each org's actual code/graph/embedding data pinned to a home region chosen at signup, with cross-region requests proxied rather than the data itself replicated. This is the production-grade version of an idea already captured, not designed, in [Chapter 4 §17](/architecture/system-design/#bring-your-own-database-byod) — worth citing directly if asked, since it shows the instinct behind BYOD and the instinct behind data-residency-at-scale are the same one, just at different points on the same spectrum.

### 12.6 — Caching and read scaling

Redis — already in the stack today, just not load-bearing yet — sits in front of the hottest graph reads (ownership, blast-radius) before reaching for read replicas; a CDN serves the dashboard's static assets; edge caching covers read-mostly graph queries where a few minutes of staleness is acceptable (an ownership graph doesn't change per-second). Same recommendation as Step 11 — the difference at 1000x scale is that it stops being optional.

### 12.7 — Cost control at extreme scale

Two levers Step 3.3's math didn't need at demo scale but does at 200,000 orgs:

- **Tiered LLM routing** — cheapest model answers first, escalate to a stronger one only when its own confidence signal is low. Turns Step 3.3's flat per-query cost into a distribution weighted toward the cheap end instead of a fixed number.
- **Content-addressed embedding dedup, with an explicit guardrail** — two tenants vendoring the same public open-source file currently re-embed identical content twice. A content-hash-keyed cache could dedup that spend at scale — but this is only safe for genuinely public/OSS content; applying it to private tenant code would leak one tenant's presence/content signal to another through cache hits, a real confidentiality bug, not just a missed optimization. Worth naming the guardrail unprompted — it's the kind of "obvious win" that's actually a trap, and interviewers notice when a candidate catches that themselves.

### 12.8 — What stays exactly the same

Worth naming explicitly, because not everything gets more complex at 1000x: the NFR-3.2 fallback contract ([Step 5.1](#51--rag-retrieval-and-the-nfr-32-fallback-contract)), the permission-union resolution model ([Step 5.2](#52--rbac-how-geteffectivepermissions-actually-resolves)), and the claim-then-transition idempotency pattern ([Step 5.3](#53--ingestion-idempotency-and-the-dead-letter-queue)) are all scale-invariant by design — they were never built assuming a single-instance ceiling, so extreme scale doesn't force them to change shape, only their storage backend to shard. Pointing this out shows you know which parts of a design are inherently scalable and which parts were scale-limited purely by *deployment* choice — a sharper distinction than treating "scale it up" as one undifferentiated problem.

## Related docs

- [Chapter 1: What Aether Is](/orientation/what-aether-is/) — the FR/NFR table this whole chapter is grounded in
- [Chapter 4: System Design](/architecture/system-design/) — the container view and data model Step 4 narrates, and §17's BYOD idea Step 12.5 builds on
- [Chapter 7: Roles & Permissions](/architecture/roles-and-permissions/) — the RBAC design behind Step 5.2 and 12.8
- [Chapter 9: Vector DB & LLM Integration](/architecture/vector-search-and-llm/) — the provider comparison table Step 3.3's math is built on
- [Chapter 10: Worker Architecture](/architecture/worker-architecture/) — the idempotency/DLQ mechanism behind Step 5.3 and 12.2
- [Chapter 16: Collaboration & Impact Analytics](/architecture/collaboration-and-impact-analytics/) — NFR-4.1, referenced in Step 1

---

That's the whole course, pitch to redesign-at-scale. From here: the [Appendix](/appendix/final-report/) has the project report and ready-to-use [agent prompts](/appendix/agent-prompts/) — reference material, come back to either any time.
