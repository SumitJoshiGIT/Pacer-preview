import { describe, expect, it, vi } from "vitest";

const query = vi.fn().mockResolvedValue(undefined);
vi.mock("../pipeline/pool.js", () => ({ pool: { query } }));

const { computeEmbeddingId, EmbeddingPipeline } = await import("../pipeline/embeddings.js");

describe("computeEmbeddingId", () => {
  const base = {
    repoId: "acme/widgets",
    commitSha: "abc123",
    filePath: "src/index.ts",
    nodeHash: "hash-1",
    sourceType: "code" as const
  };

  it("is deterministic for identical inputs", () => {
    expect(computeEmbeddingId(base)).toBe(computeEmbeddingId({ ...base }));
  });

  it("changes when any input field changes", () => {
    const original = computeEmbeddingId(base);

    expect(computeEmbeddingId({ ...base, commitSha: "def456" })).not.toBe(original);
    expect(computeEmbeddingId({ ...base, filePath: "src/other.ts" })).not.toBe(original);
    expect(computeEmbeddingId({ ...base, sourceType: "pr" })).not.toBe(original);
  });
});

describe("EmbeddingPipeline.upsert", () => {
  it("persists the source text alongside the vector, not just metadata", async () => {
    query.mockClear();
    const pipeline = new EmbeddingPipeline();
    vi.spyOn(pipeline, "embed").mockResolvedValue([[0.1, 0.2, 0.3]]);

    await pipeline.upsert([
      {
        embeddingId: "id-1",
        repoId: "repo-1",
        sourceType: "comment",
        metadata: { repo: "acme/widgets" },
        text: "the actual comment body"
      }
    ]);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("INSERT INTO embeddings (embedding_id, repo_id, source_type, metadata, text, vector)");
    expect(params).toEqual(["id-1", "repo-1", "comment", JSON.stringify({ repo: "acme/widgets" }), "the actual comment body", "[0.1,0.2,0.3]"]);
  });

  it("skips inputs with no text and never calls the database for them", async () => {
    query.mockClear();
    const pipeline = new EmbeddingPipeline();
    const embedSpy = vi.spyOn(pipeline, "embed");

    await pipeline.upsert([{ embeddingId: "id-2", repoId: "repo-1", sourceType: "comment", metadata: {} }]);

    expect(embedSpy).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});
