import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { QUEUE_NAMES } from "@aetherintel/shared";
import { processDocsGenerationJob, type DocsGenerationJob } from "./processors/docs-generation.js";
import type { WorkerConfig } from "./config.js";

/**
 * Separate queue/worker from ingestion (System Design §10's "don't block the
 * hot path" shape) — a slow or failed docs-generation run never touches
 * webhook processing. The processor itself is still a stub
 * (processDocsGenerationJob throws NotImplementedError); this wiring is real
 * so the queue is ready to drive it once that lands.
 */
export function createDocsGenerationWorker(config: WorkerConfig): Worker<DocsGenerationJob> {
  const connection = new Redis(config.redisUrl, {
    maxRetriesPerRequest: null
  });

  const worker = new Worker<DocsGenerationJob>(
    QUEUE_NAMES.docsGeneration,
    async (job) => {
      await processDocsGenerationJob(job.data);
    },
    { connection, concurrency: config.concurrency }
  );

  worker.on("failed", (job, error) => {
    console.error("[worker][docs-generation] job failed", { id: job?.id, error });
  });

  return worker;
}
