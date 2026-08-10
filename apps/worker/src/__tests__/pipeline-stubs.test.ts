import { describe, expect, it } from "vitest";
import { NotImplementedError } from "../lib/errors.js";
import { GraphStore } from "../pipeline/graph-store.js";
import { EmbeddingPipeline } from "../pipeline/embeddings.js";
import { PostgresIdempotencyStore } from "../pipeline/idempotency.js";
import { reconcileEmbeddings } from "../pipeline/reconcile.js";

describe("pipeline stubs", () => {
  it("GraphStore methods throw NotImplementedError until Postgres is wired up", async () => {
    const store = new GraphStore();

    await expect(store.upsertCommitTree({ repositoryId: "r", commitSha: "c", parentSha: null })).rejects.toThrow(
      NotImplementedError
    );
    await expect(store.upsertTreeNodes([])).rejects.toThrow(NotImplementedError);
    await expect(store.upsertDependencyEdges([])).rejects.toThrow(NotImplementedError);
  });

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

  it("PostgresIdempotencyStore methods throw NotImplementedError until wired up", async () => {
    const idempotency = new PostgresIdempotencyStore();

    await expect(idempotency.hasProcessed("delivery-1")).rejects.toThrow(NotImplementedError);
    await expect(idempotency.markProcessed("delivery-1")).rejects.toThrow(NotImplementedError);
  });

  it("reconcileEmbeddings throws NotImplementedError until wired up", async () => {
    await expect(reconcileEmbeddings()).rejects.toThrow(NotImplementedError);
  });
});
