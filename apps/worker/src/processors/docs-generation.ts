import { NotImplementedError } from "../lib/errors.js";

/**
 * FR-3.4 async docs generation — enqueued when a client requests (or a
 * future automated trigger requests) an AI-generated doc for a module/
 * entity. See llm-integration.md §4 for the intended flow this stub sketches.
 */
export interface DocsGenerationJob {
  tenantId: string;
  repositoryFullName: string;
  /** e.g. a tree_nodes.id or a symbol/module path — what's being documented. */
  targetNodeId: string;
  /** What kind of doc to produce (module overview, API summary, etc). */
  prompt: string;
  requestedAt: string;
}

/**
 * Intended flow, not yet built:
 *   1. Gather context for `targetNodeId` — its tree_nodes row, related
 *      dependency_edges, and nearby embeddings (pgvector neighbors), the
 *      same shape retrieval/retrieval.service.ts's stub retrieveContext()
 *      will eventually produce.
 *   2. Call generateDocsSynthesis({ prompt, context }) from
 *      @aetherintel/shared — high-effort, non-streaming, already implemented.
 *   3. On { ok: true }, write a new tree_nodes row (or update the existing
 *      one) holding the generated text — blocked today on the tree_nodes
 *      review-status schema gap documented in llm-integration.md §4/§7:
 *      there's nowhere yet to record pending/approved/edited/rejected.
 *   4. On { ok: false, reason: "llm_unavailable" }, requeue with backoff
 *      rather than dropping the job — unlike ingestion events, a docs job
 *      has no "degrade gracefully" fallback; there's no partial doc to fall
 *      back to.
 *   5. Notify (System Design §10/§6 review-queue UX) once a row exists.
 */
export async function processDocsGenerationJob(_job: DocsGenerationJob): Promise<void> {
  throw new NotImplementedError("processDocsGenerationJob");
}
