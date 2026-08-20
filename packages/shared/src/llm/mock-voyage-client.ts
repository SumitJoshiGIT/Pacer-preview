import { createHash } from "node:crypto";

// Dev-only substitute for a real Voyage embedding call — see voyage-client.ts's
// MOCK_EMBEDDINGS branch. Deterministic (same text -> same vector always),
// not random-per-call: that matters for idempotent re-processing (a retried
// job embedding the same text must produce the same embeddings.vector, or
// the ON CONFLICT ... DO UPDATE in embeddings.ts's upsert() would churn rows
// for no reason) and makes even rough dev-time pgvector similarity checks
// meaningful instead of pure noise.
const OUTPUT_DIMENSION = 1024;

// Same generator already used in scripts/simulate-github-activity.ts — no
// new dependency, and this project already treats it as the house PRNG for
// exactly this "deterministic fake data" purpose.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFromText(text: string): number {
  // First 4 bytes of a real hash, not text.length or a char-sum — those
  // collide far too easily (e.g. "ab"/"ba") for something meant to stand
  // in for semantically-distinct embeddings.
  return createHash("sha256").update(text).digest().readUInt32BE(0);
}

function embedOne(text: string): number[] {
  const rng = mulberry32(seedFromText(text));
  const vector = Array.from({ length: OUTPUT_DIMENSION }, () => rng() * 2 - 1);

  // Real embedding models typically return unit vectors, and pgvector's
  // <=> cosine-distance operator assumes that shape — normalize so mock
  // vectors behave the same way real ones would in a similarity query.
  const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return magnitude === 0 ? vector : vector.map((v) => v / magnitude);
}

export async function mockEmbedTexts(texts: string[]): Promise<number[][]> {
  return texts.map(embedOne);
}
