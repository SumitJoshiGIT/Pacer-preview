import type { Pool, PoolClient } from "pg";
import { NotImplementedError } from "../lib/errors.js";

export interface CommitTreeInput {
  repositoryId: string;
  commitSha: string;
  parentSha: string | null;
  authoredAt?: string;
}

export type TreeNodeType = "file" | "symbol" | "dependency";

export interface TreeNodeInput {
  commitTreeId: string;
  nodeType: TreeNodeType;
  path?: string;
  symbolName?: string;
  nodeHash: string;
  embeddingId?: string;
  metrics?: Record<string, unknown>;
}

export interface DependencyEdgeInput {
  fromNodeId: string;
  toNodeId: string;
  edgeType: string;
}

/**
 * Deterministic Postgres graph writer: repo -> commit -> tree -> file -> symbol -> dependency.
 * Never stores raw file contents (System Design §5, GitHub Integration §Design constraints).
 */
export class GraphStore {
  constructor(private readonly pool: Pool) {}

  async upsertCommitTree(input: CommitTreeInput): Promise<{ commitTreeId: string }> {
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO commit_trees (repository_id, commit_sha, parent_sha, authored_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (repository_id, commit_sha) DO UPDATE
         SET parent_sha = EXCLUDED.parent_sha,
             authored_at = COALESCE(EXCLUDED.authored_at, commit_trees.authored_at)
       RETURNING id`,
      [input.repositoryId, input.commitSha, input.parentSha, input.authoredAt ?? null]
    );
    return { commitTreeId: result.rows[0].id };
  }

  /**
   * Replaces the full tree_nodes set for one commit_tree_id: delete-then-
   * insert, not an ON CONFLICT upsert, because tree_nodes.node_hash carries
   * only a lookup INDEX (entities_by_hash), not a UNIQUE constraint
   * (infra/postgres/init.sql). This is still correct under a BullMQ retry
   * because a commit's node set is fully deterministic and reproducible
   * from the same inputs — the delete makes a retry converge on the same
   * final rows a first attempt would, instead of accumulating duplicates.
   * It also self-cleans nodes for files/symbols a future diff-based
   * population removes on a later re-run, which an ON CONFLICT upsert
   * alone would not.
   *
   * Future-phase note: dependency_edges.from_node_id/to_node_id are both
   * ON DELETE CASCADE off tree_nodes(id), so this DELETE silently
   * cascade-deletes any edges pointing at replaced nodes. Phase A never
   * writes dependency_edges (see upsertDependencyEdges below), so this has
   * no effect yet — but the future phase that populates edges must
   * re-insert them inside this same transaction, not rely on them
   * surviving it.
   */
  async upsertTreeNodes(inputs: TreeNodeInput[]): Promise<void> {
    if (inputs.length === 0) {
      return;
    }

    const commitTreeIds = new Set(inputs.map((input) => input.commitTreeId));
    if (commitTreeIds.size !== 1) {
      throw new Error(
        "GraphStore.upsertTreeNodes: all inputs must share one commitTreeId (call once per commit snapshot)"
      );
    }
    const [commitTreeId] = commitTreeIds;

    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`DELETE FROM tree_nodes WHERE commit_tree_id = $1`, [commitTreeId]);
      await client.query(
        `INSERT INTO tree_nodes (commit_tree_id, node_type, path, symbol_name, node_hash, embedding_id, metrics)
         SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::jsonb[])`,
        [
          inputs.map(() => commitTreeId),
          inputs.map((input) => input.nodeType),
          inputs.map((input) => input.path ?? null),
          inputs.map((input) => input.symbolName ?? null),
          inputs.map((input) => input.nodeHash),
          inputs.map((input) => input.embeddingId ?? null),
          inputs.map((input) => (input.metrics ? JSON.stringify(input.metrics) : null))
        ]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  /** Out of scope for Phase A — dependency-edge population is a future phase. */
  async upsertDependencyEdges(_inputs: DependencyEdgeInput[]): Promise<void> {
    throw new NotImplementedError("GraphStore.upsertDependencyEdges");
  }
}
