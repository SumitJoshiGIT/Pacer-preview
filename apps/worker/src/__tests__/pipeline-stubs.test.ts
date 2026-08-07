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

  it("EmbeddingPipeline methods throw NotImplementedError until wired up", async () => {
    const pipeline = new EmbeddingPipeline();

    await expect(pipeline.embed(["hello"])).rejects.toThrow(NotImplementedError);
    await expect(pipeline.upsert([])).rejects.toThrow(NotImplementedError);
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
