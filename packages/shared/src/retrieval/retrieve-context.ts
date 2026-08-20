import type { Pool } from "pg";
import { embedTexts } from "../llm/voyage-client.js";

// How many nearest embeddings to pull from pgvector, and how many
// graph-derived (structural, not text-similarity) rows to fold in on top.
// Not tunable via env — small, fixed budgets are enough for a first real
// pass; revisit if context quality turns out to need it.
const TOP_K = 8;
const MAX_GRAPH_ROWS = 20;
const MAX_CONTEXT_CHARS = 12000;

export interface RetrievalCitation {
  id: string;
  sourceType: string;
}

export interface RetrievedContext {
  /** Pre-formatted, merged/ranked context text — citation ids already inline, ready for an LLM. */
  text: string;
  citations: RetrievalCitation[];
}

interface VectorHitRow {
  embedding_id: string;
  source_type: string;
  metadata: Record<string, unknown>;
  text: string;
  distance: number;
}

interface DiscussionAnchorRow {
  embedding_id: string;
  tree_node_id: string;
  path: string | null;
  symbol_name: string | null;
  node_type: string;
}

interface GraphNeighborRow {
  edge_type: string;
  label: string | null;
  from_tree_node_id: string;
  from_path: string | null;
  from_symbol: string | null;
  from_node_hash: string;
  to_tree_node_id: string;
  to_path: string | null;
  to_symbol: string | null;
  to_node_hash: string;
}

interface ContextBlock {
  citation: RetrievalCitation;
  text: string;
}

/**
 * pgvector similarity search + graph traversal (System Design §9), merged and
 * ranked into one citeable context blob. Scoped to source_types that actually
 * have embeddings today (pr/issue/comment/review) — real code-content
 * embeddings (source_type: 'code') don't exist yet, so graph traversal
 * contributes structural context (paths/symbols/edges) here, not code bodies.
 *
 * A plain function taking a Pool rather than a class with DI, because both
 * apps/api (RetrievalService, HTTP + SSE) and apps/worker (the Slack-query
 * processor, no HTTP involved at all) need the identical logic against the
 * same Postgres — same reasoning packages/shared/src/llm/ already exists for.
 */
export async function retrieveContext(pool: Pool, question: string, repositoryId: string): Promise<RetrievedContext> {
  const [queryVector] = await embedTexts([question], { inputType: "query" });

  const vectorHits = await pool.query<VectorHitRow>(
    `SELECT embedding_id, source_type, metadata, text, vector <=> $1::vector AS distance
       FROM embeddings
      WHERE repo_id = $2
      ORDER BY distance
      LIMIT $3`,
    [`[${queryVector.join(",")}]`, repositoryId, TOP_K]
  );

  if (vectorHits.rows.length === 0) {
    return { text: "", citations: [] };
  }

  const blocks: ContextBlock[] = vectorHits.rows.map((row) => ({
    citation: { id: row.embedding_id, sourceType: row.source_type },
    text: `[source: ${row.embedding_id}] (${row.source_type})\n${row.text}`
  }));

  const graphBlocks = await gatherGraphContext(
    pool,
    vectorHits.rows.map((row) => row.embedding_id),
    new Set(blocks.map((block) => block.citation.id))
  );

  return mergeAndRank([...blocks, ...graphBlocks]);
}

/**
 * Structural context: for any vector hit anchored to a real tree_node (via
 * tree_node_discussions), pull its one-hop dependency_edges neighbors. No
 * code body text exists to include, so these blocks name the related
 * path/symbol and the edge relationship instead.
 */
async function gatherGraphContext(pool: Pool, embeddingIds: string[], alreadyCited: Set<string>): Promise<ContextBlock[]> {
  const anchors = await pool.query<DiscussionAnchorRow>(
    `SELECT tnd.embedding_id, tnd.tree_node_id, tn.path, tn.symbol_name, tn.node_type
       FROM tree_node_discussions tnd
       JOIN tree_nodes tn ON tn.id = tnd.tree_node_id
      WHERE tnd.embedding_id = ANY($1::text[])`,
    [embeddingIds]
  );

  if (anchors.rows.length === 0) {
    return [];
  }

  const treeNodeIds = anchors.rows.map((row) => row.tree_node_id);
  const anchorIds = new Set(treeNodeIds);
  const neighbors = await pool.query<GraphNeighborRow>(
    `SELECT de.edge_type, de.label,
            from_tn.id AS from_tree_node_id, from_tn.path AS from_path, from_tn.symbol_name AS from_symbol, from_tn.node_hash AS from_node_hash,
            to_tn.id   AS to_tree_node_id,   to_tn.path   AS to_path,   to_tn.symbol_name   AS to_symbol,   to_tn.node_hash   AS to_node_hash
       FROM dependency_edges de
       JOIN tree_nodes from_tn ON from_tn.id = de.from_node_id
       JOIN tree_nodes to_tn   ON to_tn.id   = de.to_node_id
      WHERE de.from_node_id = ANY($1::uuid[]) OR de.to_node_id = ANY($1::uuid[])
      LIMIT $2`,
    [treeNodeIds, MAX_GRAPH_ROWS]
  );

  const blocks: ContextBlock[] = [];
  const seen = new Set(alreadyCited);

  for (const row of neighbors.rows) {
    // An edge can anchor on either side (or, for a self-referential edge,
    // both) — whichever side isn't one of our anchored tree_nodes is the
    // newly-surfaced neighbor to cite. If both sides are already anchors,
    // there's nothing new to surface from this row.
    const fromIsAnchor = anchorIds.has(row.from_tree_node_id);
    const toIsAnchor = anchorIds.has(row.to_tree_node_id);
    if (fromIsAnchor === toIsAnchor) {
      continue;
    }

    const neighborPath = fromIsAnchor ? row.to_path : row.from_path;
    const neighborSymbol = fromIsAnchor ? row.to_symbol : row.from_symbol;
    const neighborHash = fromIsAnchor ? row.to_node_hash : row.from_node_hash;
    const anchorPath = fromIsAnchor ? row.from_path : row.to_path;

    if (seen.has(neighborHash)) {
      continue;
    }
    seen.add(neighborHash);

    const neighborLabel = neighborSymbol ? `${neighborPath}#${neighborSymbol}` : neighborPath;
    blocks.push({
      citation: { id: neighborHash, sourceType: "code" },
      text: `[source: ${neighborHash}] (code, path=${neighborLabel}) — related via "${row.edge_type}"${row.label ? ` (${row.label})` : ""} to ${anchorPath}`
    });
  }

  return blocks;
}

function mergeAndRank(blocks: ContextBlock[]): RetrievedContext {
  let remaining = MAX_CONTEXT_CHARS;
  const included: ContextBlock[] = [];

  for (const block of blocks) {
    if (block.text.length > remaining) {
      break;
    }
    included.push(block);
    remaining -= block.text.length;
  }

  return {
    text: included.map((block) => block.text).join("\n\n"),
    citations: included.map((block) => block.citation)
  };
}
