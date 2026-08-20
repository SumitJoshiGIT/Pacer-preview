import type { VoyageAIClient } from "voyageai";
import { mockEmbedTexts } from "./mock-voyage-client.js";

// voyage-code-3, 1024 dims (matryoshka default) — see llm-integration.md §1 for
// the full provider decision and rationale (pricing, rate limits, why one
// model covers every embeddings.source_type instead of splitting per type).
const MODEL = "voyage-code-3";
const OUTPUT_DIMENSION = 1024;

// Lazy singleton, not module-load-time: apps/api and apps/worker each load
// their own .env at process start, and constructing this eagerly at import
// time (before dotenv has run) would capture an undefined key — same class
// of bug documented in .dev/errors-frontend-auth-integration.md for
// apps/web/lib/auth-client.ts's baseURL.
let client: VoyageAIClient | undefined;

async function getVoyageClient(): Promise<VoyageAIClient> {
  if (!client) {
    const apiKey = process.env.VOYAGE_API_KEY;
    if (!apiKey) {
      throw new Error("VOYAGE_API_KEY is not configured");
    }
    const mod = await import("voyageai");
    client = new mod.VoyageAIClient({ apiKey });
  }
  return client;
}

export type VoyageInputType = "query" | "document";

/**
 * Embeds up to 1,000 texts in one call (Voyage's own per-call batch limit —
 * see llm-integration.md §1). Callers embedding more than that must chunk
 * their own batches; this function does not do it for them.
 *
 * `inputType: "query"` for the incoming question in the bot/retrieval path
 * (apps/api/src/retrieval), `"document"` for everything being indexed
 * (apps/worker/src/pipeline/embeddings.ts) — Voyage optimizes the embedding
 * differently for each, and mixing them up degrades retrieval quality
 * silently (no error, just worse similarity search results).
 *
 * Returns plain number[][] — not a Voyage SDK type — so callers never
 * depend on this provider's own shapes. See llm-integration.md §6 (BYOM):
 * this is the one piece of provider-swap headroom this pass actually
 * builds, not additional scope beyond what's already here.
 */
export async function embedTexts(texts: string[], opts: { inputType: VoyageInputType }): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  // Dev-only escape hatch: no real Voyage key exists outside apps/api's
  // .env.prod, so MOCK_EMBEDDINGS=true (apps/worker/.env) substitutes a
  // deterministic fake embedding — same shape/dimension, no network call,
  // no key required. Never set in prod, so this branch never fires there.
  if (process.env.MOCK_EMBEDDINGS === "true") {
    return mockEmbedTexts(texts);
  }

  const voyage = await getVoyageClient();
  const response = await voyage.embed({
    input: texts,
    model: MODEL,
    inputType: opts.inputType,
    outputDimension: OUTPUT_DIMENSION
  });

  const data = response.data ?? [];
  if (data.length !== texts.length) {
    throw new Error(`Voyage returned ${data.length} embeddings for ${texts.length} inputs`);
  }

  // data[].index marks each embedding's position in the request — sort by it
  // rather than assuming response order matches request order.
  return [...data]
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((item) => {
      if (!item.embedding) {
        throw new Error("Voyage response item missing embedding vector");
      }
      return item.embedding;
    });
}
