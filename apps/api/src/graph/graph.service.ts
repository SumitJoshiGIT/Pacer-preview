import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { SHARED_OWNERSHIP, type SharedOwnershipGateway } from './shared-ownership.provider';

export interface FoldedFileEntry {
  path: string;
  nodeType: string;
  nodeHash: string;
  metrics: Record<string, unknown> | null;
}

export interface FileTreeEntry extends FoldedFileEntry {
  discussionCount: number;
}

export interface DiscussionEntry {
  id: string;
  source: string;
  externalId: string;
  hunkStartLine: number | null;
  hunkEndLine: number | null;
  authorName: string | null;
  authorEmail: string | null;
  createdAt: string;
  commitSha: string;
}

export interface GraphEdge {
  fromPath: string;
  toPath: string;
  edgeType: string;
  // Only set for a symbol-level 'uses' edge — an 'imports' edge connects
  // two whole files and leaves these undefined.
  fromSymbol?: string;
  toSymbol?: string;
  label?: string;
}

export interface GraphSymbol {
  path: string;
  symbolName: string;
  kind: string | null;
  startLine: number | null;
  endLine: number | null;
}

export interface ProjectGraph {
  nodes: FileTreeEntry[];
  symbols: GraphSymbol[];
  edges: GraphEdge[];
}

export interface FileTreeResponse {
  commitSha: string;
  authorName: string | null;
  authorEmail: string | null;
  authoredAt: string | null;
  files: FileTreeEntry[];
}

export interface FileHistoryEntry {
  commitSha: string;
  authorName: string | null;
  authorEmail: string | null;
  authoredAt: string | null;
  nodeHash: string;
  metrics: Record<string, unknown> | null;
}

interface CommitTreeHeaderRow {
  commit_sha: string;
  author_name: string | null;
  author_email: string | null;
  authored_at: string | null;
}

interface TreeNodeHistoryRow {
  path: string;
  node_type: string;
  node_hash: string;
  metrics: Record<string, unknown> | null;
}

interface FileHistoryRow {
  commit_sha: string;
  author_name: string | null;
  author_email: string | null;
  authored_at: string | null;
  node_hash: string;
  metrics: Record<string, unknown> | null;
}

interface DiscussionCountRow {
  path: string;
  count: string; // pg returns bigint counts as strings
}

interface DiscussionRow {
  id: string;
  source: string;
  external_id: string;
  hunk_start_line: number | null;
  hunk_end_line: number | null;
  author_name: string | null;
  author_email: string | null;
  created_at: string;
  commit_sha: string;
}

interface GraphEdgeRow {
  from_path: string;
  from_symbol: string | null;
  to_path: string;
  to_symbol: string | null;
  edge_type: string;
  label: string | null;
}

interface GraphSymbolRow {
  path: string;
  symbol_name: string;
  metrics: Record<string, unknown> | null;
}

// OwnershipHistoryRow/Owner/Entry (and ImpactComponents/Entry below) are
// canonically defined in packages/shared now — both foldOwnership and
// foldImpact moved there (see shared-ownership.provider.ts for why the
// functions themselves need a DI seam from this CJS app). OwnershipResponse
// stays here — it's this endpoint's own {files, knowledgeIslandCount} HTTP
// response wrapper, not something apps/worker's per-path delegation needs.
export type { OwnershipHistoryRow, OwnershipOwner, OwnershipEntry, ImpactComponents, ImpactEntry, ImpactResponse } from '@aetherintel/shared';
import type { OwnershipEntry, OwnershipHistoryRow, ImpactResponse } from '@aetherintel/shared';

export interface OwnershipResponse {
  files: OwnershipEntry[];
  knowledgeIslandCount: number;
}

const FILE_HISTORY_LIMIT = 50;

/**
 * Folds a repository's full chronological tree_nodes history (each row is
 * one file's diff on one commit — added/modified/removed/renamed/etc, never
 * a full snapshot) into the current accumulated file set. Exported as a
 * pure function so it's testable directly against synthetic row sequences
 * without mocking Pool for every scenario.
 */
export function foldFileTree(rows: TreeNodeHistoryRow[]): FoldedFileEntry[] {
  const tree = new Map<string, FoldedFileEntry>();
  for (const row of rows) {
    const status = typeof row.metrics?.status === 'string' ? row.metrics.status : undefined;
    const previousPath = typeof row.metrics?.previousPath === 'string' ? row.metrics.previousPath : undefined;

    if (status === 'removed') {
      tree.delete(row.path);
      continue;
    }
    if (status === 'renamed' && previousPath) {
      tree.delete(previousPath);
    }
    tree.set(row.path, {
      path: row.path,
      nodeType: row.node_type,
      nodeHash: row.node_hash,
      metrics: row.metrics,
    });
  }
  return [...tree.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Read-only queries over the code graph (commit_trees/tree_nodes) for the
 * dashboard's file-tree/history views. Never writes — population is
 * apps/worker's job (GraphStore). "Current tree" is the chronological fold
 * of every commit's diff for the repository (see foldFileTree) — not just
 * the latest commit's own rows, since tree_nodes stores per-commit diffs,
 * not per-commit snapshots. On a multi-branch repo this still folds commits
 * from every branch together, not just the default branch — a known Phase 1
 * limitation, not a bug.
 */
@Injectable()
export class GraphService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(SHARED_OWNERSHIP) private readonly shared: SharedOwnershipGateway
  ) {}

  private async requireRepositoryId(projectId: string): Promise<string> {
    const result = await this.pool.query<{ id: string }>(`SELECT id FROM repositories WHERE project_id = $1`, [
      projectId,
    ]);
    if (result.rows.length === 0) {
      throw new NotFoundException('No repository connected to this project');
    }
    return result.rows[0].id;
  }

  async getFileTree(projectId: string): Promise<FileTreeResponse | null> {
    const repositoryId = await this.requireRepositoryId(projectId);

    const header = await this.pool.query<CommitTreeHeaderRow>(
      `SELECT commit_sha, author_name, author_email, authored_at
         FROM commit_trees
        WHERE repository_id = $1
        ORDER BY authored_at DESC NULLS LAST, id DESC
        LIMIT 1`,
      [repositoryId],
    );

    if (header.rows.length === 0) {
      return null;
    }

    // node_type = 'file' — symbol-level tree_nodes (added alongside FR-5.2's
    // symbol extraction) share a file's own `path`, so without this filter
    // they'd fold into this same map and clobber the real file entry.
    const history = await this.pool.query<TreeNodeHistoryRow>(
      `SELECT tn.path, tn.node_type, tn.node_hash, tn.metrics
         FROM commit_trees ct
         JOIN tree_nodes tn ON tn.commit_tree_id = ct.id
        WHERE ct.repository_id = $1 AND tn.node_type = 'file'
        ORDER BY ct.authored_at ASC NULLS FIRST, ct.id ASC`,
      [repositoryId],
    );

    // FR-5.1/FR-5.4 — discussion counts per path, so the tree surfaces which
    // files have active conversation without a separate click. Counted
    // across every historical tree_node for a path (discussions anchor to
    // a specific commit's node row, not a stable per-file id — see
    // GraphStore.findTreeNodeId), same reasoning getFileHistory already
    // uses to look across all commits for one path, not just the latest.
    const counts = await this.pool.query<DiscussionCountRow>(
      `SELECT tn.path, count(*)::text AS count
         FROM tree_node_discussions td
         JOIN tree_nodes tn ON tn.id = td.tree_node_id
         JOIN commit_trees ct ON ct.id = tn.commit_tree_id
        WHERE ct.repository_id = $1
        GROUP BY tn.path`,
      [repositoryId],
    );
    const discussionCountByPath = new Map(counts.rows.map((row) => [row.path, Number(row.count)]));

    const [headerRow] = header.rows;
    return {
      commitSha: headerRow.commit_sha,
      authorName: headerRow.author_name,
      authorEmail: headerRow.author_email,
      authoredAt: headerRow.authored_at,
      files: foldFileTree(history.rows).map((file) => ({
        ...file,
        discussionCount: discussionCountByPath.get(file.path) ?? 0,
      })),
    };
  }

  /** FR-5.1 — the discussion thread anchored to one file, across every commit that touched it. */
  async getDiscussions(projectId: string, path: string): Promise<DiscussionEntry[]> {
    const repositoryId = await this.requireRepositoryId(projectId);

    const result = await this.pool.query<DiscussionRow>(
      `SELECT td.id, td.source, td.external_id, td.hunk_start_line, td.hunk_end_line,
              td.author_name, td.author_email, td.created_at, ct.commit_sha
         FROM tree_node_discussions td
         JOIN tree_nodes tn ON tn.id = td.tree_node_id
         JOIN commit_trees ct ON ct.id = tn.commit_tree_id
        WHERE ct.repository_id = $1 AND tn.path = $2
        ORDER BY td.created_at DESC`,
      [repositoryId, path],
    );

    return result.rows.map((row) => ({
      id: row.id,
      source: row.source,
      externalId: row.external_id,
      hunkStartLine: row.hunk_start_line,
      hunkEndLine: row.hunk_end_line,
      authorName: row.author_name,
      authorEmail: row.author_email,
      createdAt: row.created_at,
      commitSha: row.commit_sha,
    }));
  }

  async getFileHistory(projectId: string, path: string): Promise<FileHistoryEntry[]> {
    const repositoryId = await this.requireRepositoryId(projectId);

    const result = await this.pool.query<FileHistoryRow>(
      `SELECT ct.commit_sha, ct.author_name, ct.author_email, ct.authored_at, tn.node_hash, tn.metrics
         FROM tree_nodes tn
         JOIN commit_trees ct ON ct.id = tn.commit_tree_id
        WHERE ct.repository_id = $1 AND tn.path = $2 AND tn.node_type = 'file'
        ORDER BY ct.authored_at DESC NULLS LAST
        LIMIT $3`,
      [repositoryId, path, FILE_HISTORY_LIMIT],
    );

    return result.rows.map((row) => ({
      commitSha: row.commit_sha,
      authorName: row.author_name,
      authorEmail: row.author_email,
      authoredAt: row.authored_at,
      nodeHash: row.node_hash,
      metrics: row.metrics,
    }));
  }

  // Shared by getOwnership and getImpact — both fold the same chronological
  // per-file-diff-plus-author history, just into different shapes.
  private async fetchAuthorshipHistory(repositoryId: string): Promise<OwnershipHistoryRow[]> {
    // node_type = 'file' — see the matching comment on getFileTree's own
    // history query above; symbol rows would otherwise double-count into
    // ownership/impact weight under the same path.
    const result = await this.pool.query<OwnershipHistoryRow>(
      `SELECT tn.path, tn.node_type, tn.node_hash, tn.metrics, ct.author_name, ct.author_email
         FROM commit_trees ct
         JOIN tree_nodes tn ON tn.commit_tree_id = ct.id
        WHERE ct.repository_id = $1 AND tn.node_type = 'file'
        ORDER BY ct.authored_at ASC NULLS FIRST, ct.id ASC`,
      [repositoryId],
    );
    return result.rows;
  }

  /** FR-5.3 / FR-3.1 — knowledge distribution and bus-factor risk, Chapter 16 Design 3. */
  async getOwnership(projectId: string): Promise<OwnershipResponse | null> {
    const repositoryId = await this.requireRepositoryId(projectId);
    const history = await this.fetchAuthorshipHistory(repositoryId);

    if (history.length === 0) {
      return null;
    }

    const files = this.shared.foldOwnership(history);
    return {
      files,
      knowledgeIslandCount: files.filter((f) => f.isKnowledgeIsland).length,
    };
  }

  /** FR-5.2 — explainable per-author, per-directory impact scores, Chapter 16 Design 2. */
  async getImpact(projectId: string): Promise<ImpactResponse | null> {
    const repositoryId = await this.requireRepositoryId(projectId);
    const history = await this.fetchAuthorshipHistory(repositoryId);

    if (history.length === 0) {
      return null;
    }

    return { entries: this.shared.foldImpact(history) };
  }

  /**
   * Problem 2 (canvas unification) — files as nodes, dependency_edges
   * ("imports" file-to-file, "uses" symbol-to-symbol — FR-5.2) as
   * connections, for a React Flow-style graph view. Edges are deduped to
   * the latest row per (from, to, edge_type) — an edge is only ever
   * (re)written when its *source* is re-parsed on a push
   * (GraphStore.upsertDependencyEdges), so an edge recorded 5 pushes ago
   * can still be the most current information about that pair even though
   * the node itself has since moved to a newer tree_node id. Then filtered
   * to pairs still current: both paths in the file tree for 'imports', and
   * for 'uses' additionally both (path, symbolName) pairs still present in
   * the symbols list below — so a deleted/renamed file or a since-removed
   * function doesn't show a ghost connection.
   */
  async getGraph(projectId: string): Promise<ProjectGraph | null> {
    const tree = await this.getFileTree(projectId);
    if (!tree) {
      return null;
    }

    const repositoryId = await this.requireRepositoryId(projectId);
    const currentPaths = new Set(tree.files.map((f) => f.path));

    // Symbols have no diff-style added/removed status the way files do —
    // one row per (path, symbolName) is kept, whichever commit most
    // recently touched it. A function deleted without the file itself
    // being deleted won't disappear from this list; a known limitation of
    // the regex-first approach (see pipeline/symbol-extractor.ts), not
    // hardened against here.
    const symbolRows = await this.pool.query<GraphSymbolRow>(
      `SELECT DISTINCT ON (tn.path, tn.symbol_name) tn.path, tn.symbol_name, tn.metrics
         FROM tree_nodes tn
         JOIN commit_trees ct ON ct.id = tn.commit_tree_id
        WHERE ct.repository_id = $1 AND tn.node_type = 'symbol'
        ORDER BY tn.path, tn.symbol_name, ct.authored_at DESC NULLS LAST, ct.id DESC`,
      [repositoryId],
    );
    const symbols = symbolRows.rows
      .filter((row) => currentPaths.has(row.path))
      .map((row) => ({
        path: row.path,
        symbolName: row.symbol_name,
        kind: typeof row.metrics?.kind === 'string' ? row.metrics.kind : null,
        startLine: typeof row.metrics?.startLine === 'number' ? row.metrics.startLine : null,
        endLine: typeof row.metrics?.endLine === 'number' ? row.metrics.endLine : null,
      }));
    const currentSymbolKeys = new Set(symbols.map((s) => `${s.path}#${s.symbolName}`));

    const edgeRows = await this.pool.query<GraphEdgeRow>(
      `SELECT DISTINCT ON (from_tn.path, from_tn.symbol_name, to_tn.path, to_tn.symbol_name, de.edge_type)
              from_tn.path AS from_path, from_tn.symbol_name AS from_symbol,
              to_tn.path AS to_path, to_tn.symbol_name AS to_symbol,
              de.edge_type, de.label
         FROM dependency_edges de
         JOIN tree_nodes from_tn ON from_tn.id = de.from_node_id
         JOIN tree_nodes to_tn ON to_tn.id = de.to_node_id
         JOIN commit_trees from_ct ON from_ct.id = from_tn.commit_tree_id
        WHERE from_ct.repository_id = $1
        ORDER BY from_tn.path, from_tn.symbol_name, to_tn.path, to_tn.symbol_name, de.edge_type, from_ct.authored_at DESC NULLS LAST`,
      [repositoryId],
    );

    const edges = edgeRows.rows
      .filter((row) => {
        if (row.edge_type === 'uses') {
          return (
            row.from_symbol !== null &&
            row.to_symbol !== null &&
            currentSymbolKeys.has(`${row.from_path}#${row.from_symbol}`) &&
            currentSymbolKeys.has(`${row.to_path}#${row.to_symbol}`)
          );
        }
        return currentPaths.has(row.from_path) && currentPaths.has(row.to_path);
      })
      .map((row) => ({
        fromPath: row.from_path,
        toPath: row.to_path,
        edgeType: row.edge_type,
        ...(row.from_symbol ? { fromSymbol: row.from_symbol } : {}),
        ...(row.to_symbol ? { toSymbol: row.to_symbol } : {}),
        ...(row.label ? { label: row.label } : {}),
      }));

    return { nodes: tree.files, symbols, edges };
  }
}
