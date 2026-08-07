import { describe, expect, it } from "vitest";
import { computeEmbeddingId } from "../pipeline/embeddings.js";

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
