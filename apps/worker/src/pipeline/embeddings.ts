import { createHash } from "node:crypto";
import { embedTexts } from "@aetherintel/shared";
import { pool } from "./pool.js";

export type EmbeddingSourceType = "code" | "pr" | "issue" | "comment" | "review" | "chat";

export interface EmbeddingInput {
  embeddingId: string;
  /**
   * TODO(repo-uuid-resolution): `embeddings.repo_id` is a
   * `UUID REFERENCES repositories(id)` (infra/postgres/init.sql), but
   * nothing in the ingestion pipeline resolves a GitHub repo full-name/
   * numeric id into that UUID yet — the same gap GraphStore already has
   * (see its own file's TODOs). Every current call site
   * (processors/github.ts) passes `job.repositoryFullName` here, which
   * upsert() below will fail to insert against the UUID column until that
   * resolution step exists. Documented in llm-integration.md §7.
   */
  repoId: string;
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
  async embed(texts: string[]): Promise<number[][]> {
    return embedTexts(texts, { inputType: "document" });
  }

  /**
   * Skips (and warns on) inputs missing `.text` rather than throwing — this
   * mirrors the pre-existing gap in processors/github.ts's
   * `processIssueLikeEvent`, which doesn't gather issue/comment body text
   * yet. That call-site gap is not silently patched here; upsert() just
   * doesn't fail the whole batch because of it.
   */
  async upsert(inputs: EmbeddingInput[]): Promise<void> {
    const embeddable = inputs.filter((input): input is EmbeddingInput & { text: string } => {
      if (!input.text) {
        console.warn("[worker][embeddings] skipping input with no text", { embeddingId: input.embeddingId });
        return false;
      }
      return true;
    });

    if (embeddable.length === 0) {
      return;
    }

    const vectors = await this.embed(embeddable.map((input) => input.text));

    // Per-row upserts, not a single multi-row INSERT — this pass optimizes
    // for a readable boilerplate shape, not batch throughput.
    await Promise.all(
      embeddable.map((input, i) =>
        pool.query(
          `INSERT INTO embeddings (embedding_id, repo_id, source_type, metadata, vector)
           VALUES ($1, $2, $3, $4, $5::vector)
           ON CONFLICT (embedding_id) DO UPDATE SET
             metadata = EXCLUDED.metadata,
             vector = EXCLUDED.vector`,
          [
            input.embeddingId,
            input.repoId,
            input.sourceType,
            JSON.stringify(input.metadata),
            // pg has no native pgvector type — a vector literal is just the
            // string `[v1,v2,...]` cast to ::vector server-side. No
            // `pgvector` npm dependency needed for this.
            `[${vectors[i].join(",")}]`
          ]
        )
      )
    );
  }
}
