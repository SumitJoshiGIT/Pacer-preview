import type { Pool, PoolClient } from "pg";

export interface CommitTreeInput {
  repositoryId: string;
  commitSha: string;
  parentSha: string | null;
  authoredAt?: string;
  authorName?: string | null;
  authorEmail?: string | null;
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
  /** Human-readable specifics, e.g. the imported name for a 'uses' edge. */
  label?: string;
}

export type DiscussionSource = "pr_comment" | "issue_comment" | "review_comment";

export interface DiscussionInput {
  treeNodeId: string;
  source: DiscussionSource;
  externalId: string;
  hunkStartLine?: number | null;
  hunkEndLine?: number | null;
  authorName?: string | null;
  authorEmail?: string | null;
  embeddingId?: string | null;
}

/**
 * Deterministic Postgres graph writer: repo -> commit -> tree -> file -> symbol -> dependency.
 * Never stores raw file contents (System Design §5, GitHub Integration §Design constraints).
 */
export class GraphStore {
  constructor(private readonly pool: Pool) {}

  async upsertCommitTree(input: CommitTreeInput): Promise<{ commitTreeId: string }> {
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO commit_trees (repository_id, commit_sha, parent_sha, authored_at, author_name, author_email)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (repository_id, commit_sha) DO UPDATE
         SET parent_sha = EXCLUDED.parent_sha,
             authored_at = COALESCE(EXCLUDED.authored_at, commit_trees.authored_at),
             author_name = COALESCE(EXCLUDED.author_name, commit_trees.author_name),
             author_email = COALESCE(EXCLUDED.author_email, commit_trees.author_email)
       RETURNING id`,
      [
        input.repositoryId,
        input.commitSha,
        input.parentSha,
        input.authoredAt ?? null,
        input.authorName ?? null,
        input.authorEmail ?? null
      ]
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

  /**
   * File-to-file "imports" edges (pipeline/import-extractor.ts) and
   * symbol-to-symbol "uses" edges (pipeline/symbol-extractor.ts) — the
   * dependency_edges writer. ON CONFLICT DO NOTHING against the table's own
   * (from_node_id, to_node_id, edge_type) primary key makes this
   * retry/redelivery-safe the same way insertDiscussion is.
   */
  async upsertDependencyEdges(inputs: DependencyEdgeInput[]): Promise<void> {
    if (inputs.length === 0) {
      return;
    }
    await this.pool.query(
      `INSERT INTO dependency_edges (from_node_id, to_node_id, edge_type, label)
       SELECT * FROM unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[])
       ON CONFLICT (from_node_id, to_node_id, edge_type) DO NOTHING`,
      [
        inputs.map((i) => i.fromNodeId),
        inputs.map((i) => i.toNodeId),
        inputs.map((i) => i.edgeType),
        inputs.map((i) => i.label ?? null)
      ]
    );
  }

  /**
   * FR-5.1 (Chapter 16 Design 1) — resolves the tree_node a discussion
   * should anchor to: the file at this exact path, in the commit_tree for
   * this exact commit. Returns null (never throws) when nothing matches —
   * the caller skips cleanly, same convention as every other "no match"
   * case in this pipeline.
   *
   * Note: upsertTreeNodes above does a delete-then-insert per commit_tree_id
   * (regenerating node ids each time), so a discussion anchored here would
   * be cascade-deleted if that same commit_tree_id's nodes were ever
   * rewritten later (e.g. a retried job re-processing the same commit).
   * Narrow edge case in practice — retries only happen after a job throws,
   * and a job that already wrote tree_nodes successfully has no reason to
   * be retried — not hardened against here.
   */
  async findTreeNodeId(repositoryId: string, commitSha: string, path: string): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT tn.id
         FROM tree_nodes tn
         JOIN commit_trees ct ON ct.id = tn.commit_tree_id
        WHERE ct.repository_id = $1 AND ct.commit_sha = $2 AND tn.path = $3 AND tn.node_type = 'file'
        LIMIT 1`,
      [repositoryId, commitSha, path]
    );
    return result.rows[0]?.id ?? null;
  }

  /**
   * Same shape as findTreeNodeId above, but for a symbol node — a file's
   * path alone is ambiguous once that file also has symbol rows sharing
   * it (findTreeNodeId's own node_type = 'file' filter exists for exactly
   * this reason), so symbol lookups need path + symbolName together.
   */
  async findSymbolNodeId(repositoryId: string, commitSha: string, path: string, symbolName: string): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT tn.id
         FROM tree_nodes tn
         JOIN commit_trees ct ON ct.id = tn.commit_tree_id
        WHERE ct.repository_id = $1 AND ct.commit_sha = $2 AND tn.path = $3 AND tn.symbol_name = $4 AND tn.node_type = 'symbol'
        LIMIT 1`,
      [repositoryId, commitSha, path, symbolName]
    );
    return result.rows[0]?.id ?? null;
  }

  /**
   * FR-5.1 — anchors one discussion comment to a tree_node. ON CONFLICT DO
   * NOTHING on (source, external_id) makes this safe under BullMQ retry /
   * webhook redelivery, same idempotency shape as upsertCommitTree's
   * ON CONFLICT (repository_id, commit_sha).
   */
  async insertDiscussion(input: DiscussionInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO tree_node_discussions
         (tree_node_id, source, external_id, hunk_start_line, hunk_end_line, author_name, author_email, embedding_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (source, external_id) DO NOTHING`,
      [
        input.treeNodeId,
        input.source,
        input.externalId,
        input.hunkStartLine ?? null,
        input.hunkEndLine ?? null,
        input.authorName ?? null,
        input.authorEmail ?? null,
        input.embeddingId ?? null
      ]
    );
  }
}
