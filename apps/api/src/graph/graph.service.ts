import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';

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

interface OwnershipHistoryRow extends TreeNodeHistoryRow {
  author_name: string | null;
  author_email: string | null;
}

export interface OwnershipOwner {
  authorName: string | null;
  authorEmail: string | null;
  share: number; // 0..1, sums to 1 across one file's owners
}

export interface OwnershipEntry {
  path: string;
  owners: OwnershipOwner[];
  isKnowledgeIsland: boolean; // top owner's share >= 0.95 (CodeScene's definition)
}

export interface OwnershipResponse {
  files: OwnershipEntry[];
  knowledgeIslandCount: number;
}

const FILE_HISTORY_LIMIT = 50;
const KNOWLEDGE_ISLAND_THRESHOLD = 0.95;

interface AuthorWeight {
  authorName: string | null;
  authorEmail: string | null;
  weight: number;
}

/**
 * Folds a repository's full chronological history into per-file authorship
 * shares — FR-5.3 / Chapter 16 Design 3. Mirrors foldFileTree's presence
 * semantics exactly (delete on 'removed', carry state across 'renamed') so
 * a path's weight map exists if and only if foldFileTree would consider it
 * currently present; this fold just does one extra thing per row, adding
 * that row's diff size to a per-author weight instead of only overwriting
 * the latest node. Weight uses `additions` as a proxy for "wrote this" —
 * deliberately not lines-of-code or commit count, which are the exact
 * gameable metrics this design is reacting to (see Chapter 16).
 *
 * v1 simplification (documented, not accidental): a path's weight is only
 * accumulated from rows recorded under that exact current path string, and
 * resets to empty on 'removed' — so a file deleted and later re-added at
 * the same path starts fresh rather than crediting whoever wrote the
 * earlier, now-gone version. Pre-rename history transfers across a rename
 * (the content is the same file), but pre-deletion history does not.
 */
export function foldOwnership(rows: OwnershipHistoryRow[]): OwnershipEntry[] {
  const weights = new Map<string, Map<string, AuthorWeight>>();

  for (const row of rows) {
    const status = typeof row.metrics?.status === 'string' ? row.metrics.status : undefined;
    const previousPath = typeof row.metrics?.previousPath === 'string' ? row.metrics.previousPath : undefined;

    if (status === 'removed') {
      weights.delete(row.path);
      continue;
    }
    if (status === 'renamed' && previousPath && weights.has(previousPath)) {
      weights.set(row.path, weights.get(previousPath)!);
      weights.delete(previousPath);
    }

    const pathWeights = weights.get(row.path) ?? new Map<string, AuthorWeight>();
    weights.set(row.path, pathWeights);

    const authorKey = row.author_email ?? row.author_name ?? 'unknown';
    const additions = typeof row.metrics?.additions === 'number' ? row.metrics.additions : 1;
    const existing = pathWeights.get(authorKey);
    pathWeights.set(authorKey, {
      authorName: row.author_name,
      authorEmail: row.author_email,
      weight: (existing?.weight ?? 0) + additions,
    });
  }

  const entries: OwnershipEntry[] = [];
  for (const [path, pathWeights] of weights) {
    const total = [...pathWeights.values()].reduce((sum, w) => sum + w.weight, 0) || 1;
    const owners = [...pathWeights.values()]
      .map((w) => ({ authorName: w.authorName, authorEmail: w.authorEmail, share: w.weight / total }))
      .sort((a, b) => b.share - a.share);
    entries.push({ path, owners, isKnowledgeIsland: owners[0].share >= KNOWLEDGE_ISLAND_THRESHOLD });
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

export interface ImpactComponents {
  churnAdjustedDiffSize: number;
  hotspotProximity: number;
  reviewEngagement: number | null; // null = not yet computed — pending FR-5.1 (discussion-thread ingestion)
}

export interface ImpactEntry {
  authorName: string | null;
  authorEmail: string | null;
  pathPrefix: string;
  score: number;
  components: ImpactComponents;
}

export interface ImpactResponse {
  entries: ImpactEntry[];
}

function pathPrefixOf(path: string): string {
  const slash = path.indexOf('/');
  return slash === -1 ? 'root' : path.slice(0, slash);
}

/**
 * Folds history into explainable per-author, per-directory impact scores —
 * FR-5.2 / Chapter 16 Design 2. `components` is the explainability contract:
 * every score decomposes into named, independently-inspectable factors
 * (NFR-4.1) — never render `score` without `components` alongside it.
 *
 * Only two of the three components Chapter 16 documents are computable
 * today: `churnAdjustedDiffSize` (diff size, not raw LOC/commit count — the
 * exact gameable metrics this design exists to avoid) and
 * `hotspotProximity` (a bonus for touching files with more than one owner,
 * from foldOwnership — contested code is higher-stakes than an isolated
 * file only one person ever edits). `reviewEngagement` needs FR-5.1's
 * tree_node_discussions table, which doesn't exist yet — it stays an
 * explicit `null`, never a fake 0, so the UI can say "not yet available"
 * instead of silently understating every score identically.
 *
 * Like getFileHistory, this does not currently attribute impact from
 * before a rename — only diffs recorded under a file's *current* path
 * count. Same deliberately-deferred limitation already documented for the
 * Code Graph view, not a new gap introduced here.
 *
 * Entries are NOT sorted by score — alphabetical by pathPrefix then
 * author. This is per-section impact data, not a cross-team ranking, and a
 * score-sorted response would read as exactly the leaderboard NFR-4.1
 * exists to prevent.
 */
export function foldImpact(rows: OwnershipHistoryRow[]): ImpactEntry[] {
  const ownership = foldOwnership(rows);
  const distinctOwnerCountByPath = new Map<string, number>();
  for (const entry of ownership) {
    distinctOwnerCountByPath.set(entry.path, entry.owners.length);
  }

  interface Accum {
    authorName: string | null;
    authorEmail: string | null;
    pathPrefix: string;
    churnAdjustedDiffSize: number;
    hotspotProximity: number;
  }
  const accum = new Map<string, Accum>();

  for (const row of rows) {
    if (!distinctOwnerCountByPath.has(row.path)) {
      continue; // file no longer exists — its historical diffs don't count toward current impact
    }
    const status = typeof row.metrics?.status === 'string' ? row.metrics.status : undefined;
    if (status === 'removed') continue;

    const authorKey = row.author_email ?? row.author_name ?? 'unknown';
    const pathPrefix = pathPrefixOf(row.path);
    const key = `${authorKey}::${pathPrefix}`;
    const additions = typeof row.metrics?.additions === 'number' ? row.metrics.additions : 0;
    const deletions = typeof row.metrics?.deletions === 'number' ? row.metrics.deletions : 0;
    const ownerCount = distinctOwnerCountByPath.get(row.path) ?? 1;

    const existing = accum.get(key) ?? {
      authorName: row.author_name,
      authorEmail: row.author_email,
      pathPrefix,
      churnAdjustedDiffSize: 0,
      hotspotProximity: 0,
    };
    existing.churnAdjustedDiffSize += additions + deletions;
    existing.hotspotProximity += Math.max(ownerCount - 1, 0);
    accum.set(key, existing);
  }

  return [...accum.values()]
    .map((a) => ({
      authorName: a.authorName,
      authorEmail: a.authorEmail,
      pathPrefix: a.pathPrefix,
      score: a.churnAdjustedDiffSize + a.hotspotProximity,
      components: {
        churnAdjustedDiffSize: a.churnAdjustedDiffSize,
        hotspotProximity: a.hotspotProximity,
        reviewEngagement: null,
      },
    }))
    .sort(
      (a, b) =>
        a.pathPrefix.localeCompare(b.pathPrefix) ||
        (a.authorEmail ?? a.authorName ?? '').localeCompare(b.authorEmail ?? b.authorName ?? ''),
    );
}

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
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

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

    const files = foldOwnership(history);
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

    return { entries: foldImpact(history) };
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
