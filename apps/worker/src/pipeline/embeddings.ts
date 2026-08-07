import { createHash } from "node:crypto";
import { NotImplementedError } from "../lib/errors.js";

export type EmbeddingSourceType = "code" | "pr" | "issue" | "comment" | "review" | "chat";

export interface EmbeddingInput {
  embeddingId: string;
  sourceType: EmbeddingSourceType;
  metadata: Record<string, unknown>;
  text?: string;
}

export interface ComputeEmbeddingIdParams {
  repoId: string;
  commitSha: string;
  filePath: string;
  nodeHash: string;
  sourceType: EmbeddingSourceType;
}

/**
 * `hash(repo_id + commit_sha + file_path + node_hash + source_type)`, per the
 * GitHub Integration doc's "Atomic updates" section. Pure and deterministic, so
 * re-processing the same entity always yields the same `embeddings.embedding_id`.
 */
export function computeEmbeddingId(params: ComputeEmbeddingIdParams): string {
  const { repoId, commitSha, filePath, nodeHash, sourceType } = params;
  return createHash("sha256").update(`${repoId}:${commitSha}:${filePath}:${nodeHash}:${sourceType}`).digest("hex");
}

/** Turns discussion/code text into vectors and upserts them into pgvector. */
export class EmbeddingPipeline {
  async embed(_texts: string[]): Promise<number[][]> {
    throw new NotImplementedError("EmbeddingPipeline.embed");
  }

  async upsert(_inputs: EmbeddingInput[]): Promise<void> {
    throw new NotImplementedError("EmbeddingPipeline.upsert");
  }
}
