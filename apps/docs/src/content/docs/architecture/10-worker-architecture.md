---
title: 'Chapter 10: Worker Architecture'
description: How apps/worker actually processes GitHub ingestion jobs — BullMQ bootstrap, idempotency, the code graph writer, repository resolution, and the embedding pipeline.
slug: architecture/worker-architecture
---

:::note[Chapter 10 · Part II — Architecture]
**What you'll learn:** how the BullMQ worker actually turns a queued webhook event into rows in the code graph and vector store — idempotency, repository resolution, the graph writer, and exactly where the real implementation still stops short of the full design. **Builds on:** [Chapter 8](/architecture/github-integration/)'s webhook contract and worker-processing design, and [Chapter 9](/architecture/vector-search-and-llm/)'s embedding pipeline, which this chapter shows wired into a real job handler.
:::

`apps/worker` is the consumer side of the pipeline [Chapter 8](/architecture/github-integration/) designed: it pulls jobs off Redis/BullMQ and turns them into rows in `commit_trees`/`tree_nodes` (the code graph) and `embeddings` (the vector store). This chapter documents the pipeline **as actually built today** — not the design proposal, the real code — including what's genuinely working, what's still a documented placeholder, and the one gap that currently blocks the whole thing from running end to end against a live GitHub webhook.

## Two workers, one process

`apps/worker/src/index.ts` bootstraps two independent BullMQ `Worker` instances in a single Node process, both created from `apps/worker/src/worker.ts`/`docs-generation-worker.ts` and torn down together on `SIGINT`/`SIGTERM`:

```mermaid
flowchart LR
  subgraph Queues [Redis / BullMQ]
    ING[("ingestion-events")]
    DLQ[("ingestion-events-dlq")]
    DOCS[("docs-generation-jobs")]
  end

  ING --> IW[createIngestionWorker]
  IW -->|retries exhausted| DLQ
  DOCS --> DW[createDocsGenerationWorker]
```

Both queue names come from `packages/shared/src/queues.ts`'s `QUEUE_NAMES` — the same constants [Chapter 9](/architecture/vector-search-and-llm/#step-4--docs-generation-flow-fr-34) referenced for the docs-generation flow. Concurrency (`WORKER_CONCURRENCY`, default 5) and `REDIS_URL` come from `apps/worker/src/config.ts`; `docs-generation-jobs` consumes `processDocsGenerationJob`, which is still a pure stub (see [Gaps](#whats-still-not-built) below) — this chapter is mostly about the ingestion worker, the one with real pipeline code behind it.

## The ingestion job handler

`worker.ts`'s handler is short, but every step matters:

```mermaid
sequenceDiagram
  participant Q as ingestion-events queue
  participant W as createIngestionWorker
  participant ID as PostgresIdempotencyStore
  participant P as processGithubEvent / processSlackEvent
  participant DLQ as DeadLetterQueue

  Q->>W: deliver job (IngestionJob)
  W->>ID: hasProcessed(deliveryId)
  alt already done
    ID-->>W: true
    W-->>Q: ack, no-op
  else not yet processed
    ID-->>W: false
    W->>P: dispatch by job.source
    alt success
      P-->>W: ok
      W->>ID: markProcessed(deliveryId)
    else throws
      W-->>Q: BullMQ retries (bounded backoff)
      Note over W,DLQ: only once attemptsMade >= attempts
      W->>DLQ: push(job.data, error)
    end
  end
```

`source: "github"` dispatches to `processGithubEvent`; `"slack"`/`"discord"` both dispatch to `processSlackEvent` (there's no separate Discord parser — matches [Chapter 8](/architecture/github-integration/)'s "Out of scope here: FR2" framing, so this path is a documented stub, see below). Anything else throws, which is the correct behavior for an unrecognized job shape — it should retry and eventually dead-letter, not silently disappear.

## Idempotency: two ends of one contract

`PostgresIdempotencyStore` reads and updates `ingestion_idempotency` — it never inserts:

```ts
async hasProcessed(deliveryId: string): Promise<boolean> {
  const result = await this.pool.query<{ status: string }>(
    `SELECT status FROM ingestion_idempotency WHERE delivery_id = $1`,
    [deliveryId]
  );
  return result.rows[0]?.status === "done";
}

async markProcessed(deliveryId: string): Promise<void> {
  await this.pool.query(
    `UPDATE ingestion_idempotency SET status = 'done', completed_at = now() WHERE delivery_id = $1`,
    [deliveryId]
  );
}
```

The row itself is created elsewhere — `apps/api`'s webhook handler (`GithubService`) already does a real, working `INSERT ... ON CONFLICT ... WHERE status <> 'done' RETURNING` claim against this exact table before this worker ever sees a job. That's the split [Chapter 8](/architecture/github-integration/#reliability-security-and-backpressure) describes: `webhook/` issues the claim, the worker performs the duplicate check and transitions it to done. A missing row is treated as "never claimed" (`false`), not an error — useful in practice, since it means this pipeline is fully testable by constructing an `IngestionJob` by hand, independent of whichever end normally creates the claim.

## Repository resolution

Every graph and embedding row needs a `repositories.id` UUID, but `IngestionJob` only carries GitHub's own numeric `repositoryId`. `RepositoryResolver` bridges the two with a plain, read-only lookup:

```ts
async resolveRepositoryId(githubRepoId: number | null): Promise<string | null> {
  if (githubRepoId === null) {
    return null;
  }
  const result = await this.pool.query<{ id: string }>(
    `SELECT id FROM repositories WHERE github_repo_id = $1`,
    [githubRepoId]
  );
  return result.rows[0]?.id ?? null;
}
```

Deliberately read-only: creating a `repositories` row requires a `project_id`, which only exists once someone has connected that repo through the product's own "Configure Repositories" flow in `apps/api` — the worker has no project context to invent one from. `processGithubEvent` calls this once per dispatch and treats `null` — either because `githubRepoId` itself was `null`, or because no row matched yet — as a clean skip: log a warning, return, no retry. That distinction matters: a not-yet-connected repo is an expected, common state, not a transient failure worth burning retry attempts on.

`installation`/`installation_repositories` events skip resolution entirely — they're allowlist-sync events `apps/api`'s `GithubService.syncInstallationRepos` already owns, carry no embeddable text, and can be installation-scoped with no single repo at all.

## The code graph writer — `GraphStore`

`upsertCommitTree` is a straightforward upsert, keyed on the schema's own `UNIQUE (repository_id, commit_sha)`:

```sql
INSERT INTO commit_trees (repository_id, commit_sha, parent_sha, authored_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (repository_id, commit_sha) DO UPDATE
  SET parent_sha = EXCLUDED.parent_sha,
      authored_at = COALESCE(EXCLUDED.authored_at, commit_trees.authored_at)
RETURNING id
```

`upsertTreeNodes` is less obvious, because `tree_nodes.node_hash` carries only a lookup index (`entities_by_hash`), not a `UNIQUE` constraint — there's no natural `ON CONFLICT` target. Instead it replaces the whole node set for one `commit_tree_id` inside a transaction: `BEGIN; DELETE FROM tree_nodes WHERE commit_tree_id = $1; INSERT ...; COMMIT`. This is deliberate, not a shortcut — a commit's node set is fully deterministic from the same inputs, so delete-then-insert converges a BullMQ retry to the same final rows a first attempt would, and (unlike an upsert) it self-cleans nodes that disappear on a later re-run once real diff-based population exists. One caveat worth knowing before extending this: `dependency_edges` are `ON DELETE CASCADE` off `tree_nodes(id)`, so this delete would silently remove any edges pointing at replaced nodes — harmless today since `upsertDependencyEdges` is still a stub, but a future edge-population pass needs to re-insert edges inside this same transaction, not assume they survive it.

## Turning discussion text into embeddings

[Chapter 9](/architecture/vector-search-and-llm/#step-1--embedding-provider) already covers `EmbeddingPipeline` itself (Voyage call, deterministic `embedding_id`, the pgvector upsert) — what changed in this pass is what actually reaches it. `processIssueLikeEvent` previously built an `EmbeddingInput` with no `text` field at all, so `issues`/`issue_comment`/`pull_request_review`/`pull_request_review_comment` events produced zero embeddings, silently (`EmbeddingPipeline.upsert` skips-and-warns on missing text rather than failing the batch). GitHub already sends the relevant text inline in the webhook payload — no API call needed — so the fix is pure extraction:

| Event type | Text source |
| --- | --- |
| `issues` | `payload.issue.title` + `payload.issue.body` |
| `issue_comment`, `pull_request_review_comment` | `payload.comment.body` |
| `pull_request_review` | `payload.review.body` |

## Event dispatch — what's real, what's still a placeholder

| Event | What happens today |
| --- | --- |
| `push` | Resolves the repo, upserts the `commit_tree`, but still writes exactly **one placeholder `tree_node`** per push (path = the ref, not a real per-file diff) — unchanged from before this pass. Real per-file diffing needs a GitHub API client (installation-token exchange + Contents/Compare API) that doesn't exist anywhere in the repo yet. |
| `pull_request` | Resolves the repo; re-syncs the `commit_tree` on `synchronize`; always embeds title + body. Graph work is commit-level only — no file-level nodes for the PR's diff. |
| `issues`, `issue_comment`, `pull_request_review`, `pull_request_review_comment` | Resolves the repo, extracts real text (see above), embeds it. Fully real for the text-embedding half; these events never touch the code graph, by design — they're discussion, not code. |
| `installation`, `installation_repositories` | Acknowledged and no-opped — allowlist sync is `apps/api`'s job, not this worker's. |

## What's still not built {#whats-still-not-built}

Documented as stubs (throwing `NotImplementedError`, not silently no-op'ing — the same convention [the repository map](/orientation/repository-map/) describes), not hidden:

- **`GraphStore.upsertDependencyEdges`** — dependency-edge population.
- **Real per-file diffing** for `push` events — blocked on a GitHub API client with installation-token auth.
- **Slack/Discord processing** (`stripPii` throws unconditionally) — explicitly out of scope, matching [Chapter 8](/architecture/github-integration/)'s FR2 framing.
- **`processDocsGenerationJob`** and **`reconcileEmbeddings`** — later phases per [Chapter 9 §7](/architecture/vector-search-and-llm/#step-7--gaps-and-build-order).

The bigger gap sits just outside this file entirely: **nothing in the running system currently pushes a job onto `ingestion-events`.** `apps/api`'s webhook handler verifies the signature, claims idempotency, and logs to `ingestion_events` — but its own code comments say plainly that it stops there; there's no `Queue.add(...)` call anywhere in `apps/api`, and it has no `bullmq`/`ioredis` dependency to make one with. Everything in this chapter is real and independently tested (see below), but a real GitHub webhook can't reach it yet — that producer is the natural next piece of work.

## Testing this without a live webhook

Since nothing enqueues a job yet, both the test suite (`apps/worker/src/__tests__/`) and manual verification construct an `IngestionJob` by hand and call `processGithubEvent` or the pipeline classes directly — mocking the `pg` `Pool` for unit tests (`GraphStore`/`PostgresIdempotencyStore`/`RepositoryResolver` all take an injected `Pool`, exactly so this works without a live database), and a real local Postgres for integration-level smoke checks. This is the same shape [Chapter 12](/working-on-aether/testing-strategy/) recommends generally: fast, DB-mocked unit tests for the pipeline classes' SQL, plus a manual live pass against the real schema before trusting a change.

## Related docs

- [GitHub Integration](/architecture/github-integration/) — the webhook contract, event matrix, and worker-processing design this chapter implements
- [Vector DB & LLM Integration](/architecture/vector-search-and-llm/) — the embedding provider decision and pipeline this chapter wires into a real job handler
- [System Design](/architecture/system-design/) — the container view and ingestion-pipeline sequence diagram this worker is one half of
- [Repository Map](/orientation/repository-map/) — `apps/worker`'s file layout

---

**Continue to [Chapter 11: Frontend Design Strategy](/frontend/design-strategy/)** — the backend architecture is now covered end to end; next, the UI it's built to serve.
