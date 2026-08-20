import { describe, expect, it, vi } from "vitest";

const embedTexts = vi.fn();
vi.mock("../../llm/voyage-client.js", () => ({ embedTexts }));

const { retrieveContext } = await import("../retrieve-context.js");

function makePool(responses: Array<{ rows: unknown[] }>) {
  const query = vi.fn();
  for (const response of responses) {
    query.mockResolvedValueOnce(response);
  }
  return { query } as never;
}

describe("retrieveContext", () => {
  it("returns empty context and citations when the repo has no embeddings yet", async () => {
    embedTexts.mockResolvedValue([[0.1, 0.2, 0.3]]);
    const pool = makePool([{ rows: [] }]);

    const result = await retrieveContext(pool, "how does auth work?", "repo-1");

    expect(result).toEqual({ text: "", citations: [] });
  });

  it("embeds the question with inputType \"query\", scoped to the given repo id", async () => {
    embedTexts.mockResolvedValue([[0.1, 0.2, 0.3]]);
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });

    await retrieveContext({ query } as never, "how does auth work?", "repo-1");

    expect(embedTexts).toHaveBeenCalledWith(["how does auth work?"], { inputType: "query" });
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("FROM embeddings");
    expect(params[1]).toBe("repo-1");
  });

  it("merges vector hits with graph-derived structural context, citing both", async () => {
    embedTexts.mockResolvedValue([[0.1, 0.2, 0.3]]);
    const pool = makePool([
      {
        rows: [
          { embedding_id: "emb-1", source_type: "comment", metadata: {}, text: "left a review comment here", distance: 0.1 }
        ]
      },
      {
        rows: [{ embedding_id: "emb-1", tree_node_id: "node-1", path: "src/auth.ts", symbol_name: null, node_type: "file" }]
      },
      {
        rows: [
          {
            edge_type: "imports",
            label: null,
            from_tree_node_id: "node-1",
            from_path: "src/auth.ts",
            from_symbol: null,
            from_node_hash: "hash-auth",
            to_tree_node_id: "node-2",
            to_path: "src/session.ts",
            to_symbol: null,
            to_node_hash: "hash-session"
          }
        ]
      }
    ]);

    const result = await retrieveContext(pool, "how does auth work?", "repo-1");

    expect(result.citations).toEqual([
      { id: "emb-1", sourceType: "comment" },
      { id: "hash-session", sourceType: "code" }
    ]);
    expect(result.text).toContain("left a review comment here");
    expect(result.text).toContain("src/session.ts");
  });

  it("skips a graph edge where both endpoints are already anchors (nothing new to surface)", async () => {
    embedTexts.mockResolvedValue([[0.1, 0.2, 0.3]]);
    const pool = makePool([
      { rows: [{ embedding_id: "emb-1", source_type: "review", metadata: {}, text: "text", distance: 0.1 }] },
      { rows: [{ embedding_id: "emb-1", tree_node_id: "node-1", path: "a.ts", symbol_name: null, node_type: "file" }] },
      {
        rows: [
          {
            edge_type: "imports",
            label: null,
            from_tree_node_id: "node-1",
            from_path: "a.ts",
            from_symbol: null,
            from_node_hash: "hash-a",
            to_tree_node_id: "node-1",
            to_path: "a.ts",
            to_symbol: null,
            to_node_hash: "hash-a"
          }
        ]
      }
    ]);

    const result = await retrieveContext(pool, "question", "repo-1");

    expect(result.citations).toEqual([{ id: "emb-1", sourceType: "review" }]);
  });

  it("truncates the lowest-ranked blocks once the character budget is exceeded", async () => {
    embedTexts.mockResolvedValue([[0.1, 0.2, 0.3]]);
    const pool = makePool([
      {
        rows: [
          { embedding_id: "emb-1", source_type: "comment", metadata: {}, text: "x".repeat(11900), distance: 0.1 },
          { embedding_id: "emb-2", source_type: "comment", metadata: {}, text: "y".repeat(500), distance: 0.2 }
        ]
      },
      { rows: [] } // no discussion anchors
    ]);

    const result = await retrieveContext(pool, "question", "repo-1");

    expect(result.citations).toEqual([{ id: "emb-1", sourceType: "comment" }]);
  });
});
