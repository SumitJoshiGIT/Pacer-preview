import { describe, expect, it } from "vitest";
import { NotImplementedError } from "../lib/errors.js";
import { EmbeddingPipeline } from "../pipeline/embeddings.js";
import { reconcileEmbeddings } from "../pipeline/reconcile.js";

// GraphStore and PostgresIdempotencyStore are no longer stubs — see
// graph-store.test.ts and idempotency.test.ts for their real coverage.
describe("pipeline stubs", () => {
  // EmbeddingPipeline is no longer a stub (see pipeline/embeddings.ts) — it
  // calls the real Voyage client and Postgres pool, neither of which is
  // available in this test environment without live credentials/a DB, so
  // its behavior isn't asserted here. `upsert([])` is still safe to call
  // with no live dependencies since the empty-batch short-circuit runs
  // before either is touched.
  it("EmbeddingPipeline.upsert no-ops on an empty batch without touching Voyage or Postgres", async () => {
    const pipeline = new EmbeddingPipeline();

    await expect(pipeline.upsert([])).resolves.toBeUndefined();
  });

  it("reconcileEmbeddings throws NotImplementedError until wired up", async () => {
    await expect(reconcileEmbeddings()).rejects.toThrow(NotImplementedError);
  });
});
