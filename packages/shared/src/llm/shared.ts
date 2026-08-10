export interface SynthesizeAnswerInput {
  question: string;
  /** Pre-formatted, already-merged/ranked retrieval context — citations'
   *  source ids should already be inline in this text for the model to cite. */
  context: string;
  citationInstructions?: string;
}

export type SynthesizeAnswerResult =
  | { ok: true; stream: AsyncIterable<string> }
  | { ok: false; reason: "llm_unavailable" };

export interface GenerateDocsSynthesisInput {
  /** Instructions for what kind of doc to produce (e.g. module overview, API summary). */
  prompt: string;
  /** Gathered context for the module/entity being documented (tree_nodes, dependency_edges, embeddings). */
  context: string;
}

export type GenerateDocsSynthesisResult = { ok: true; text: string } | { ok: false; reason: "llm_unavailable" };

export const DEFAULT_CITATION_INSTRUCTIONS = `You are Aether's codebase assistant. Answer the user's question using only
the provided context (code excerpts, PR/issue/comment text, graph
relationships). Every factual claim must cite the embedding_id or node_hash
it came from, in the form [source: <id>]. If the context doesn't contain
enough information to answer, say so plainly instead of guessing.`;

type FallbackResult<T> = { ok: true; value: T } | { ok: false; reason: "llm_unavailable" };

/**
 * The NFR-3.2 contract in one place, shared by every provider client: "On
 * LLM failure in the retrieval path, fall back to the last cached
 * graph-only result rather than failing the request." Each provider client
 * passes its own SDK's error-base-class check (Anthropic.APIError,
 * OpenAI/DeepSeek's APIError, Gemini's ApiError) — every typed exception
 * that SDK raises for a failed request already extends that one base
 * class, so a single instanceof check per provider covers all of them.
 * Anything that ISN'T that provider's error (a real bug — bad request
 * shape, auth misconfiguration, a thrown value that isn't even an SDK
 * error) rethrows rather than being silently swallowed into a fallback
 * that would hide it.
 */
export async function runWithFallback<T>(
  fn: () => Promise<T>,
  isProviderError: (err: unknown) => boolean
): Promise<FallbackResult<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    if (isProviderError(err)) {
      return { ok: false, reason: "llm_unavailable" };
    }
    throw err;
  }
}
