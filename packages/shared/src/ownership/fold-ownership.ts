import type { Pool } from "pg";

export interface OwnershipHistoryRow {
  path: string;
  node_type: string;
  node_hash: string;
  metrics: Record<string, unknown> | null;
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

interface AuthorWeight {
  authorName: string | null;
  authorEmail: string | null;
  weight: number;
}

const KNOWLEDGE_ISLAND_THRESHOLD = 0.95;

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
 * A plain function taking rows rather than a class with DI, because both
 * apps/api (GraphService's whole-project getOwnership) and apps/worker
 * (the Slack-query processor's per-path delegation, via getPathOwners
 * below) need the identical algorithm against the same Postgres.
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
    const status = typeof row.metrics?.status === "string" ? row.metrics.status : undefined;
    const previousPath = typeof row.metrics?.previousPath === "string" ? row.metrics.previousPath : undefined;

    if (status === "removed") {
      weights.delete(row.path);
      continue;
    }
    if (status === "renamed" && previousPath && weights.has(previousPath)) {
      weights.set(row.path, weights.get(previousPath)!);
      weights.delete(previousPath);
    }

    const pathWeights = weights.get(row.path) ?? new Map<string, AuthorWeight>();
    weights.set(row.path, pathWeights);

    const authorKey = row.author_email ?? row.author_name ?? "unknown";
    const additions = typeof row.metrics?.additions === "number" ? row.metrics.additions : 1;
    const existing = pathWeights.get(authorKey);
    pathWeights.set(authorKey, {
      authorName: row.author_name,
      authorEmail: row.author_email,
      weight: (existing?.weight ?? 0) + additions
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
  const slash = path.indexOf("/");
  return slash === -1 ? "root" : path.slice(0, slash);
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
 * tree_node_discussions table's review-comment volume, which isn't folded
 * in yet — it stays an explicit `null`, never a fake 0, so the UI can say
 * "not yet available" instead of silently understating every score
 * identically.
 *
 * Moved here alongside foldOwnership (rather than staying a standalone
 * function in apps/api/src/graph/graph.service.ts) because it calls
 * foldOwnership internally — keeping them in the same package avoids
 * needing a CJS/ESM DI seam just for one pure function to call another.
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
    const status = typeof row.metrics?.status === "string" ? row.metrics.status : undefined;
    if (status === "removed") continue;

    const authorKey = row.author_email ?? row.author_name ?? "unknown";
    const pathPrefix = pathPrefixOf(row.path);
    const key = `${authorKey}::${pathPrefix}`;
    const additions = typeof row.metrics?.additions === "number" ? row.metrics.additions : 0;
    const deletions = typeof row.metrics?.deletions === "number" ? row.metrics.deletions : 0;
    const ownerCount = distinctOwnerCountByPath.get(row.path) ?? 1;

    const existing = accum.get(key) ?? {
      authorName: row.author_name,
      authorEmail: row.author_email,
      pathPrefix,
      churnAdjustedDiffSize: 0,
      hotspotProximity: 0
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
        reviewEngagement: null
      }
    }))
    .sort(
      (a, b) =>
        a.pathPrefix.localeCompare(b.pathPrefix) ||
        (a.authorEmail ?? a.authorName ?? "").localeCompare(b.authorEmail ?? b.authorName ?? "")
    );
}

/**
 * Owners of one specific path — the primitive the Slack bot's delegation
 * feature needs (which of a *cited* file's owners to @mention), as opposed
 * to GraphService.getOwnership()'s whole-project listing. Folds the same
 * way as foldOwnership, just pre-scoped to one path in SQL so the history
 * fetched is bounded by that file's own commit count, not the whole repo's.
 * Trade-off from that scoping: unlike the whole-repo fold, this can't see a
 * previousPath's rows (filtered out by the WHERE clause), so a file renamed
 * into this path won't carry its pre-rename authorship credit — acceptable
 * for "who's the likely person to ping about this file today", not
 * acceptable if this were ever reused for the full ownership report.
 */
export async function getPathOwners(pool: Pool, repositoryId: string, path: string): Promise<OwnershipOwner[]> {
  const result = await pool.query<OwnershipHistoryRow>(
    `SELECT tn.path, tn.node_type, tn.node_hash, tn.metrics, ct.author_name, ct.author_email
       FROM commit_trees ct
       JOIN tree_nodes tn ON tn.commit_tree_id = ct.id
      WHERE ct.repository_id = $1 AND tn.node_type = 'file' AND tn.path = $2
      ORDER BY ct.authored_at ASC NULLS FIRST, ct.id ASC`,
    [repositoryId, path]
  );

  if (result.rows.length === 0) {
    return [];
  }

  const [entry] = foldOwnership(result.rows);
  return entry?.owners ?? [];
}
