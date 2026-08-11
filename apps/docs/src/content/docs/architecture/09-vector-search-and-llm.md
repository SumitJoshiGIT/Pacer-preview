---
title: 'Chapter 9: Vector DB & LLM Integration'
description: Embedding provider, generation model choices, the RAG bot flow, async docs generation, and the NFR-3.2 failure contract.
slug: architecture/vector-search-and-llm
---

:::note[Chapter 9 · Part II — Architecture]
**What you'll learn:** which embedding/generation providers Aether uses and why, the two request flows that actually call an LLM, and the failure contract when one is down. **Builds on:** [Chapter 8](/architecture/github-integration/)'s ingested data and [Chapter 4](/architecture/system-design/)'s `embeddings` table sketch, which this chapter fills in.
:::

[System Design](/architecture/system-design/) sketches the `embeddings` table (§5) and a retrieval flow (§9), but neither the embedding pipeline nor any LLM generation code exists yet, and §9 never actually shows a generation step — despite [requirements.md](/orientation/what-aether-is/)'s own glossary defining this system as RAG ("retrieval-**augmented generation**"), not retrieval alone. This document is that missing design: which providers, why, the two request flows that actually call an LLM, and the failure contract NFR-3.2 already commits to. It corrects one error in System Design §5 along the way (the `embeddings.vector` dimension) and is the doc that section now points to for the "why."

## Step 1 — Embedding provider

Anthropic has no embeddings API, so this is a second provider decision on top of Claude.

| Choice | Value | Why |
| --- | --- | --- |
| Provider | [Voyage AI](https://voyageai.com) | Anthropic's own recommended embeddings partner |
| Model | `voyage-code-3` | Code-specialized; also handles the natural-language `source_type`s (`pr`/`issue`/`comment`/`review`/`chat`) reasonably well since that text is code-adjacent discussion, not general prose |
| Dimensions | **1024** (Voyage's own default; matryoshka-capable — 256/512/1024/2048 all available without retraining) | Corrects `system-design.md` §5's `VECTOR(1536)`, which was a placeholder sized for an unrelated (OpenAI-shaped) embedding convention. 1024 stays comfortably under pgvector's practical per-index dimension ceiling for `ivfflat`, unlike 2048 — no reason to pay the larger vector's storage/index cost for a project this size |
| Max input | 32,000 tokens/text | Covers essentially every individual file/symbol/comment this project embeds; only unusually large generated/vendored files would need pre-chunking, which is out of scope for this pass |
| Batching | Up to 1,000 texts/API call | `EmbeddingPipeline.embed()` should batch a webhook event's texts into as few calls as practical, not one call per text |
| Pricing | $0.18 / 1M tokens | **First 200M tokens/account are free** — likely covers this project's entire build-and-demo embedding budget without touching a paid tier |
| Rate limits (free tier) | 2,000 RPM / 3M TPM for `voyage-code-3` | Comfortably above what a project at NFR-1.3's ~500 webhooks/min scale would generate in embedding calls |
| npm package | [`voyageai`](https://www.npmjs.com/package/voyageai) (`voyage-ai/typescript-sdk`) | Verified against the registry, not assumed |

**One model, one shared vector space.** The `embeddings` table has a single `vector` column and a single `ivfflat` index across every `source_type` — splitting code and chat embeddings across two models would mean two incompatible vector spaces sharing one index, which the current schema doesn't accommodate and isn't worth a schema change for at this stage. `voyage-code-3` embeds everything.

## Step 2 — Generation provider

**Multi-provider by design, not single-vendor.** Claude was the original default, but a plain per-token cost comparison (below, researched and verified against each vendor's own pricing page in Aug 2026 — third-party aggregators disagreed with each other and with the vendors' own numbers often enough that only primary sources were trusted) makes it a poor default for a cost-constrained project's high-frequency path. `packages/shared/src/llm/` ships **four** provider clients — Claude, Gemini, OpenAI, DeepSeek — behind one dispatcher (`provider.ts`), selected per-path via env var. Every caller (`apps/api/src/retrieval`, `apps/worker`'s docs-generation worker) imports `synthesizeAnswer`/`generateDocsSynthesis` from `@aetherintel/shared` and never touches a specific provider's client file — the dispatcher is the only code that knows which provider is active.

| Provider | Cheap-tier model | $/1M in / out | Free tier | Notes |
| --- | --- | --- | --- | --- |
| **Gemini** | `gemini-3.1-flash-lite` | $0.25 / $1.50 | Yes, recurring (rate-limited, not token-capped) | **Default for the Q&A path** — cheapest option with an ongoing free tier, not just a one-time credit |
| OpenAI | `gpt-5-nano` | $0.05 / $0.40 | None | Cheapest per-token of all four, but no free tier — a real bill from request one |
| DeepSeek | `deepseek-v4-flash` | $0.14 / $0.28 (cache miss) | None | DeepSeek's own pricing docs flag an upcoming price increase — don't treat this as a stable baseline |
| Claude | `claude-haiku-4-5` | $1.00 / $5.00 | None | ~4–20x the others' input cost; kept as a selectable option, not the default |

Strong-tier models (used for docs generation, see below) cost more per token everywhere — `claude-opus-5`, `gemini-2.5-pro`, `gpt-5.4`, `deepseek-v4-pro`. This is the *second* half of the cost split: cheap-and-frequent vs. strong-and-rare, applied independently of which provider is selected.

There are two, meaningfully different call sites, and they don't share a provider or a model by default:

| | Bot Q&A (`POST /query`, FR-4.1) | Docs generation (FR-3.4) |
| --- | --- | --- |
| Trigger | User asks a question | Async job (worker), not user-blocking |
| Latency budget | **NFR-1.2: first token < 1.2s** | None — a human (lead/admin) reviews the output later |
| Call shape | streamed (`messages.stream()` / `generateContentStream()` / `chat.completions.create({stream:true})`, provider-dependent) — a blocking call cannot meet the budget regardless of model | non-streaming is fine |
| Effort | low — higher effort means more thinking before the first token | high — thoroughness matters more than speed, and a human is the safety net before anything is permanently indexed |
| Provider env var | `RETRIEVAL_PROVIDER` (default **`gemini`**) | `DOCS_GENERATION_PROVIDER` (default **`claude`**) |
| Model env var | `<PROVIDER>_RETRIEVAL_MODEL`, e.g. `GEMINI_RETRIEVAL_MODEL` | `<PROVIDER>_DOCS_GENERATION_MODEL`, e.g. `CLAUDE_DOCS_GENERATION_MODEL` |

Why `claude` stays the docs-generation default even though it's the most expensive Q&A option: that path is async and infrequent (triggered per-module, not per-request), so quality matters more than cost there specifically — an explicit call made when this design was revisited, not an oversight. Every provider/model choice is env-overridable independent of the others — switching `RETRIEVAL_PROVIDER` doesn't touch `DOCS_GENERATION_PROVIDER`, and each provider's own cheap-vs-strong model split (e.g. Claude: Haiku for retrieval, Opus for docs-gen) is independent of *which* provider is selected for which path. See [Step 6](#step-6--provider-flexibility) for what this dispatcher does and doesn't give you.

**Model-ID landmines found while verifying this (Aug 2026, don't trust these blindly forever):**
- `gemini-2.5-flash-lite` — cheaper than `gemini-3.1-flash-lite` on paper, but Google's own release notes schedule it for shutdown in October 2026. Defaulting to it would have shipped boilerplate broken within months.
- DeepSeek's API is OpenAI-compatible enough to reuse the `openai` SDK with a different `baseURL`, but it is **not** a perfect mirror: it uses `max_tokens`, not OpenAI's newer `max_completion_tokens`, and has no `reasoning_effort` parameter at all. Copy-pasting the OpenAI client's request shape onto DeepSeek's baseURL would have sent a field it silently ignores at best.
- OpenAI's `APIError` is **not** accessible as `OpenAI.APIError` off the default client import the way `Anthropic.APIError` is off Anthropic's — it needs a separate named import (`import OpenAI, { APIError } from "openai"`). The two SDKs look similar enough (same codegen family) to assume parity that doesn't actually hold.

**Prompt caching** is only implemented on Claude's client (`cache_control: {type: "ephemeral"}` on the system prompt). Gemini has an equivalent (context caching), but it's a separate explicit API — create a cached-content resource ahead of time, reference it by ID — not a per-request flag, and building that is real additional scope this pass doesn't cover. OpenAI/DeepSeek aren't given any caching treatment either. This means per-call cost for non-Claude providers is slightly higher than the raw per-token table above suggests on repeat calls; not accounted for in [Step 8](#step-8--rough-cost-estimate)'s estimate.

## Step 3 — RAG bot Q&A flow

```mermaid
sequenceDiagram
  participant C as Client (web/bot)
  participant API as apps/api (retrieval module)
  participant VOY as Voyage AI
  participant PG as Postgres + pgvector
  participant LLM as LLM (RETRIEVAL_PROVIDER, default Gemini)

  C->>API: POST /query {question}
  API->>VOY: embed(question, input_type="query")
  VOY-->>API: query vector
  par
    API->>PG: pgvector similarity search (embeddings)
  and
    API->>PG: graph traversal (tree_nodes, dependency_edges)
  end
  API->>API: merge + rank results
  API->>LLM: streamed synthesis — system prompt + merged context + question
  LLM-->>API: streamed tokens
  API-->>C: streamed, cited answer
```

This is the step System Design §9 is currently missing — its flowchart goes straight from `MERGE → CITE → OUT` with no synthesis in between, which doesn't match FR-4.1's actual requirement ("answer channel questions", not "list matching chunks"). §9 has been updated to add a `SYNTH` node pointing back here.

Every citation `Claude` renders must trace to a real `embedding_id`/`node_hash` the retrieval step returned — the system prompt instructs this explicitly, and the response schema (`QueryResponse.citations[]`) makes it structural, not just a prompting convention, so a caller can render a working link back to GitHub/Slack for every claim.

## Step 4 — Docs-generation flow (FR-3.4)

```mermaid
flowchart LR
  TRIGGER[Trigger: schedule / post-index / admin action] --> Q[(docs-generation-jobs queue)]
  Q --> WRK[Worker: gather context<br/>tree_nodes + dependency_edges + embeddings for a module]
  WRK --> LLM[LLM DOCS_GENERATION_PROVIDER,<br/>default Claude, high effort, non-streaming]
  LLM --> PEND[Write pending doc row]
  PEND --> NOTIF[Notification]
  NOTIF --> REVIEW[Docs review queue UX<br/>System Design §6/§10]
```

Reuses the same "don't block the hot path" shape System Design §10 already establishes for report generation: a separate BullMQ queue (`docs-generation-jobs`, added to `QUEUE_NAMES`) rather than synchronous computation, so a slow or failed doc-generation run never touches webhook processing.

**Open schema gap, not resolved in this pass:** the review queue's own state machine (`pending → approved | edited | rejected`) has nowhere to live. `tree_nodes` — the table System Design §10 implies this state machine sits on — has no status column at all today (verified against `infra/postgres/init.sql`; only `embeddings.source_type` exists, and that's a different table). Before this flow is buildable end-to-end, someone needs to decide: a new nullable column on `tree_nodes` (e.g. `review_status TEXT CHECK (review_status IN ('pending','approved','edited','rejected'))`, meaningful only when the node represents an AI-generated doc), a new dedicated table, or folding the status into `metrics JSONB`. This document intentionally does not pick one — see [Step 7](#step-7--gaps-and-build-order).

## Step 5 — NFR-3.2 failure contract

> "On LLM failure in the retrieval path, fall back to the last cached graph-only result rather than failing the request." — requirements.md

This is a concrete code contract, not aspirational language, and it's implemented once and shared by all four provider clients — `packages/shared/src/llm/shared.ts`'s `runWithFallback()`:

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

Each provider client (`claude-client.ts`, `gemini-client.ts`, `openai-client.ts`, `deepseek-client.ts`) calls this with its own SDK's error-base-class check — `err instanceof Anthropic.APIError`, `err instanceof ApiError` (Gemini's, imported from `@google/genai`), `err instanceof APIError` (OpenAI/DeepSeek's, imported from `openai` — **not** accessible as `OpenAI.APIError`, see Step 2's landmines list). Every typed exception each SDK raises for a failed request already extends that one base class (verified against each package's installed type definitions, not assumed — Anthropic's has no separate `APIStatusError` despite that being a plausible-sounding name), so one `instanceof` check per provider covers all of them; a fake most-specific-first chain would just be dead branches. On a match, `runWithFallback` returns a discriminated `{ ok: false, reason: "llm_unavailable" }` rather than throwing. The caller (`retrieval.service.ts`'s `synthesize()`) turns that into the raw retrieved context, unsynthesized, rather than a failed `POST /query`, regardless of which provider is active. Webhooks are never dropped to protect this path either — they degrade to the dead-letter queue instead, per System Design §14; the LLM path degrades to graph-only results, never a 5xx.

## Step 6 — Provider flexibility

Two distinct things live under "flexibility" here — worth being precise about which one this pass actually built, because they solve different problems:

**Built: operator-level provider switching.** `RETRIEVAL_PROVIDER`/`DOCS_GENERATION_PROVIDER` env vars pick which of the four `packages/shared/src/llm/*-client.ts` files answers each path, resolved once per process at call time (`provider.ts`'s dispatcher). This is a real, working cost lever — whoever deploys Aether picks the cheapest provider that meets their quality bar, or mixes providers per path, without touching `apps/api`/`apps/worker` code. This is what Step 2's comparison table and defaults are for.

**Not built: bring-your-own-key (BYOM) / bring-your-own-database (BYOD).** The still-deferred idea, in the same spirit as [System Design §17](/architecture/system-design/#bring-your-own-database-byod): an individual *client/tenant* of a deployed Aether instance supplying their **own** API key or database — so that specific tenant's usage bills to their account, not the platform's — rather than the *operator* picking one provider for everyone. That's a materially bigger feature (per-tenant credential storage, routing requests through a tenant-scoped client instance instead of one process-wide singleton per provider) and remains genuinely not designed or scheduled, per the user's own explicit framing when this was first captured: worth not accidentally foreclosing, not a design constraint to build toward yet.

What this pass's provider-switching work happens to preserve for that future: each provider client's public functions still return plain, provider-agnostic shapes (`number[][]` for embeddings; plain text/async-iterable-of-strings for generation — never a raw SDK type) rather than leaking provider-specific types into `apps/api`/`apps/worker` call sites. A future per-tenant BYOM mechanism would extend `provider.ts`'s dispatch (tenant ID → provider + key, instead of env var → provider) without touching any caller — the same headroom the original single-provider design already banked, just exercised now instead of left theoretical.

## Step 7 — Gaps and build order

Mirrors System Design §16's convention — concrete, in dependency order:

1. **Worker Postgres pool** (`apps/worker/src/pipeline/pool.ts`) — the worker currently has no `pg` dependency or Postgres client at all; nothing in this design can write to `embeddings` without it.
2. **Real `EmbeddingPipeline`** (`apps/worker/src/pipeline/embeddings.ts`) — `embed()` calling Voyage, `upsert()` writing to Postgres via (1).
3. **Repository UUID resolution** — `embeddings.repo_id` is `UUID NOT NULL REFERENCES repositories(id)`, but nothing in the ingestion pipeline resolves a GitHub repo's full name/numeric ID into that UUID yet. This is a **pre-existing gap**, already called out in `infra/postgres/init.sql`'s own comments above `commit_trees` (identical problem `GraphStore.upsertCommitTree` already has) — not something newly introduced here. Until it's built, `EmbeddingPipeline.upsert()` calls will fail their `repositories` foreign-key check at the database level; the boilerplate in this pass passes a placeholder value behind an explicit `// TODO` for exactly this reason, not silently.
4. **`retrieval` module, real implementation** — the module scaffold (controller/DTOs/service) ships in this pass; `retrieveContext()` (the pgvector search + graph traversal + merge/rank) stays a stub, since it depends on (2) and (3) existing first.
5. **Docs-generation queue + processor** — the queue name and worker wiring ship in this pass; the processor itself stays a stub pending (2)/(3) and the schema decision below.
6. **`tree_nodes` review-status schema decision** — see [Step 4](#step-4--docs-generation-flow-fr-34). Blocks the docs-generation processor from having anywhere to write its output.
7. **`POST /query` added to `openapi.yaml`** — the contract is documented here and in the retrieval module's DTOs; the spec file itself needs the path/schema entries added so it stays the source of truth (`apps/api/STRUCTURE.md`'s own convention).

## Step 8 — Rough cost estimate

Using the verified pricing above, at this project's likely scale (a handful of connected repos, single-digit demo users), with the current defaults (`RETRIEVAL_PROVIDER=gemini`, `DOCS_GENERATION_PROVIDER=claude`):

- **Embeddings**: a full initial index of a mid-sized repo (thousands of files/symbols/PRs/issues) is very unlikely to exceed low tens of millions of tokens — comfortably inside Voyage's 200M free tokens/account. Ongoing incremental embedding on new commits/PRs/comments is a small fraction of that per event. This free allowance is a one-time account-level grant, not recurring — but for a project at this scale, it's unlikely to ever be exhausted.
- **Bot Q&A**: at `gemini-3.1-flash-lite` ($0.25/$1.50 per MTok), a typical RAG turn (a few thousand input tokens of retrieved context + question, a few hundred output tokens of answer) costs a small fraction of a cent per query — and Gemini's free tier likely covers this project's entire demo traffic without touching the paid tier at all. Switching `RETRIEVAL_PROVIDER=openai` (`gpt-5-nano`, $0.05/$0.40) would be cheaper still per-token, at the cost of no free tier.
- **Docs generation**: at `claude-opus-5` ($5/$25 per MTok), an async, infrequent job (triggered per-module, not per-request) — cost here is bounded by how often it's scheduled/triggered, not by user traffic. This is deliberately the priciest model in the whole stack, kept that way because this specific path's quality bar matters more than its cost.

None of this is likely to be the binding cost constraint for a project at this scale; Postgres/Redis hosting and Render's compute are more likely to dominate. Revisit this estimate once real usage data exists — and re-verify the pricing table in Step 2 before trusting it, this landscape moved multiple times even during this project's own research pass.

## Related docs

- [System Design](/architecture/system-design/) — §5 (schema), §9 (retrieval flow), §16 (build order), §17 (BYOD/BYOM)
- [GitHub Integration](/architecture/github-integration/) — where the ingested code/PR/issue/comment text this pipeline embeds actually comes from
- [Software Requirements](/orientation/what-aether-is/) — FR-2.2, FR-3.4, FR-4.1, NFR-1.2, NFR-3.2

---

**Continue to [Chapter 10: Worker Architecture](/architecture/worker-architecture/)** — the embedding pipeline just designed here is one piece of a bigger job processor; next, how the whole thing actually runs.
