import { describe, expect, it, vi } from "vitest";
import { GraphStore } from "../pipeline/graph-store.js";
import { NotImplementedError } from "../lib/errors.js";

describe("GraphStore", () => {
  describe("upsertCommitTree", () => {
    it("upserts on (repository_id, commit_sha) and returns the row id", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ id: "tree-1" }] });
      const store = new GraphStore({ query } as never);

      const result = await store.upsertCommitTree({ repositoryId: "repo-1", commitSha: "sha-1", parentSha: "sha-0" });

      expect(result).toEqual({ commitTreeId: "tree-1" });
      expect(query.mock.calls[0][0]).toContain("INSERT INTO commit_trees");
      expect(query.mock.calls[0][0]).toContain("ON CONFLICT (repository_id, commit_sha)");
      expect(query.mock.calls[0][1]).toEqual(["repo-1", "sha-1", "sha-0", null]);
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
    it("still throws NotImplementedError (dependency-edge population is a future phase)", async () => {
      const store = new GraphStore({ query: vi.fn() } as never);
      await expect(store.upsertDependencyEdges([])).rejects.toThrow(NotImplementedError);
    });
  });
});
