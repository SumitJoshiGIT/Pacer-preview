import { describe, expect, it, vi } from "vitest";
import { GraphStore } from "../pipeline/graph-store.js";

describe("GraphStore", () => {
  describe("upsertCommitTree", () => {
    it("upserts on (repository_id, commit_sha) and returns the row id", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ id: "tree-1" }] });
      const store = new GraphStore({ query } as never);

      const result = await store.upsertCommitTree({ repositoryId: "repo-1", commitSha: "sha-1", parentSha: "sha-0" });

      expect(result).toEqual({ commitTreeId: "tree-1" });
      expect(query.mock.calls[0][0]).toContain("INSERT INTO commit_trees");
      expect(query.mock.calls[0][0]).toContain("ON CONFLICT (repository_id, commit_sha)");
      expect(query.mock.calls[0][1]).toEqual(["repo-1", "sha-1", "sha-0", null, null, null]);
    });

    it("passes author name/email through when provided", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ id: "tree-1" }] });
      const store = new GraphStore({ query } as never);

      await store.upsertCommitTree({
        repositoryId: "repo-1",
        commitSha: "sha-1",
        parentSha: null,
        authorName: "Ada Lovelace",
        authorEmail: "ada@example.com"
      });

      expect(query.mock.calls[0][1]).toEqual(["repo-1", "sha-1", null, null, "Ada Lovelace", "ada@example.com"]);
    });
  });

  describe("upsertTreeNodes", () => {
    it("no-ops on an empty array without touching the pool", async () => {
      const connect = vi.fn();
      const store = new GraphStore({ connect } as never);

      await store.upsertTreeNodes([]);

      expect(connect).not.toHaveBeenCalled();
    });

    it("throws if inputs span more than one commitTreeId", async () => {
      const store = new GraphStore({ connect: vi.fn() } as never);

      await expect(
        store.upsertTreeNodes([
          { commitTreeId: "tree-1", nodeType: "file", nodeHash: "h1" },
          { commitTreeId: "tree-2", nodeType: "file", nodeHash: "h2" }
        ])
      ).rejects.toThrow();
    });

    it("deletes existing nodes for the commit tree then bulk-inserts the fresh set inside a transaction", async () => {
      const query = vi.fn().mockResolvedValue({});
      const client = { query, release: vi.fn() };
      const connect = vi.fn().mockResolvedValue(client);
      const store = new GraphStore({ connect } as never);

      await store.upsertTreeNodes([
        { commitTreeId: "tree-1", nodeType: "file", path: "a.ts", nodeHash: "h1", embeddingId: "e1" }
      ]);

      const calls = query.mock.calls.map((c) => String(c[0]));
      expect(calls[0]).toContain("BEGIN");
      expect(calls[1]).toContain("DELETE FROM tree_nodes");
      expect(query.mock.calls[1][1]).toEqual(["tree-1"]);
      expect(calls[2]).toContain("INSERT INTO tree_nodes");
      expect(query.mock.calls[2][1][0]).toEqual(["tree-1"]);
      expect(calls[3]).toContain("COMMIT");
      expect(client.release).toHaveBeenCalled();
    });

    it("rolls back and releases the client if the insert fails", async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({}) // DELETE
        .mockRejectedValueOnce(new Error("boom")); // INSERT
      const client = { query, release: vi.fn() };
      const connect = vi.fn().mockResolvedValue(client);
      const store = new GraphStore({ connect } as never);

      await expect(
        store.upsertTreeNodes([{ commitTreeId: "tree-1", nodeType: "file", nodeHash: "h1" }])
      ).rejects.toThrow("boom");
      expect(query).toHaveBeenCalledWith("ROLLBACK");
      expect(client.release).toHaveBeenCalled();
    });
  });

  describe("upsertDependencyEdges", () => {
    it("no-ops on an empty array without touching the pool", async () => {
      const query = vi.fn();
      const store = new GraphStore({ query } as never);

      await store.upsertDependencyEdges([]);

      expect(query).not.toHaveBeenCalled();
    });

    it("bulk-inserts edges with ON CONFLICT DO NOTHING for redelivery safety", async () => {
      const query = vi.fn().mockResolvedValue({});
      const store = new GraphStore({ query } as never);

      await store.upsertDependencyEdges([
        { fromNodeId: "node-a", toNodeId: "node-b", edgeType: "imports" },
        { fromNodeId: "node-a", toNodeId: "node-c", edgeType: "imports" }
      ]);

      expect(query.mock.calls[0][0]).toContain("INSERT INTO dependency_edges");
      expect(query.mock.calls[0][0]).toContain("ON CONFLICT (from_node_id, to_node_id, edge_type) DO NOTHING");
      expect(query.mock.calls[0][1]).toEqual([
        ["node-a", "node-a"],
        ["node-b", "node-c"],
        ["imports", "imports"],
        [null, null]
      ]);
    });

    it("passes each edge's label through, defaulting to null when absent", async () => {
      const query = vi.fn().mockResolvedValue({});
      const store = new GraphStore({ query } as never);

      await store.upsertDependencyEdges([{ fromNodeId: "node-a", toNodeId: "node-b", edgeType: "uses", label: "helper" }]);

      expect(query.mock.calls[0][1]).toEqual([["node-a"], ["node-b"], ["uses"], ["helper"]]);
    });
  });

  describe("findTreeNodeId", () => {
    it("returns the matching tree_node id for a repository/commit/path", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ id: "node-1" }] });
      const store = new GraphStore({ query } as never);

      const result = await store.findTreeNodeId("repo-1", "sha-1", "src/a.ts");

      expect(result).toBe("node-1");
      expect(query.mock.calls[0][1]).toEqual(["repo-1", "sha-1", "src/a.ts"]);
    });

    it("returns null instead of throwing when nothing matches", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const store = new GraphStore({ query } as never);

      expect(await store.findTreeNodeId("repo-1", "sha-1", "src/gone.ts")).toBeNull();
    });

    it("restricts the match to node_type = 'file', so a symbol row sharing the path can't match instead", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const store = new GraphStore({ query } as never);

      await store.findTreeNodeId("repo-1", "sha-1", "src/a.ts");

      expect(query.mock.calls[0][0]).toContain("tn.node_type = 'file'");
    });
  });

  describe("findSymbolNodeId", () => {
    it("returns the matching symbol node id for a repository/commit/path/symbolName", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ id: "symbol-1" }] });
      const store = new GraphStore({ query } as never);

      const result = await store.findSymbolNodeId("repo-1", "sha-1", "src/a.ts", "consumer");

      expect(result).toBe("symbol-1");
      expect(query.mock.calls[0][1]).toEqual(["repo-1", "sha-1", "src/a.ts", "consumer"]);
      expect(query.mock.calls[0][0]).toContain("tn.node_type = 'symbol'");
    });

    it("returns null instead of throwing when nothing matches", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const store = new GraphStore({ query } as never);

      expect(await store.findSymbolNodeId("repo-1", "sha-1", "src/a.ts", "gone")).toBeNull();
    });
  });

  describe("insertDiscussion", () => {
    it("inserts with ON CONFLICT (source, external_id) DO NOTHING for redelivery safety", async () => {
      const query = vi.fn().mockResolvedValue({});
      const store = new GraphStore({ query } as never);

      await store.insertDiscussion({
        treeNodeId: "node-1",
        source: "review_comment",
        externalId: "12345",
        hunkStartLine: 10,
        hunkEndLine: 12,
        authorName: "octocat",
        embeddingId: "embed-1"
      });

      expect(query.mock.calls[0][0]).toContain("INSERT INTO tree_node_discussions");
      expect(query.mock.calls[0][0]).toContain("ON CONFLICT (source, external_id) DO NOTHING");
      expect(query.mock.calls[0][1]).toEqual(["node-1", "review_comment", "12345", 10, 12, "octocat", null, "embed-1"]);
    });

    it("defaults optional fields to null", async () => {
      const query = vi.fn().mockResolvedValue({});
      const store = new GraphStore({ query } as never);

      await store.insertDiscussion({ treeNodeId: "node-1", source: "review_comment", externalId: "1" });

      expect(query.mock.calls[0][1]).toEqual(["node-1", "review_comment", "1", null, null, null, null, null]);
    });
  });
});
