import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { QUEUE_NAMES, type SlackQueryJob } from "@aetherintel/shared";
import { processSlackQueryEvent } from "./processors/slack-query.js";
import type { WorkerConfig } from "./config.js";

/**
 * Separate queue/worker from ingestion (same "don't block the hot path"
 * shape docs-generation-worker.ts already uses) — idempotency is already
 * claimed in apps/api's SlackWebhookController before a job ever reaches
 * here (ingestion_idempotency, source='slack'), so this worker doesn't need
 * its own dedup check the way the ingestion worker does.
 */
export function createSlackQueryWorker(config: WorkerConfig): Worker<SlackQueryJob> {
  const connection = new Redis(config.redisUrl, {
    maxRetriesPerRequest: null
  });

  const worker = new Worker<SlackQueryJob>(
    QUEUE_NAMES.slackQuery,
    async (job) => {
      await processSlackQueryEvent(job.data);
    },
    { connection, concurrency: config.concurrency }
  );

  worker.on("failed", (job, error) => {
    console.error("[worker][slack] job failed", { id: job?.id, error });
  });

  return worker;
}
