import type { IngestionJob } from "@aetherintel/shared";
import { NotImplementedError } from "../lib/errors.js";
import { EmbeddingPipeline, computeEmbeddingId } from "../pipeline/embeddings.js";

const embeddings = new EmbeddingPipeline();

/**
 * Strip PII and filter noise before anything is embedded, per FR-1.2 in
 * Software Requirements. Not implemented yet — this is the gate that must run
 * before any Slack/Discord text reaches `EmbeddingPipeline`.
 */
function stripPii(_text: string): string {
  throw new NotImplementedError("stripPii");
}

export async function processSlackEvent(job: IngestionJob): Promise<void> {
  console.log("[worker][slack] processing event", {
    deliveryId: job.deliveryId,
    eventType: job.eventType,
    hasPayload: Boolean(job.payload)
  });

  const payload = job.payload && typeof job.payload === "object" ? (job.payload as Record<string, unknown>) : {};
  const rawText = typeof payload.text === "string" ? payload.text : "";
  const cleanText = stripPii(rawText);

  await embeddings.upsert([
    {
      embeddingId: computeEmbeddingId({
        repoId: job.tenantId,
        commitSha: "n/a",
        filePath: `chat/${job.entityId ?? job.deliveryId}`,
        nodeHash: job.deliveryId,
        sourceType: "chat"
      }),
      // Same repo-uuid-resolution gap as processors/github.ts: tenantId
      // isn't a repositories.id UUID either. This call site is unreachable
      // today anyway (stripPii() above always throws), so it isn't hit.
      repoId: job.tenantId,
      sourceType: "chat",
      metadata: { tenantId: job.tenantId, eventType: job.eventType },
      text: cleanText
    }
  ]);
}
