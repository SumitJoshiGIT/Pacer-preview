import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { QUEUE_NAMES, type IngestionJob } from "@aetherintel/shared";
import { processGithubEvent } from "./processors/github.js";
import { processSlackEvent } from "./processors/slack.js";
import { PostgresIdempotencyStore } from "./pipeline/idempotency.js";
import { DeadLetterQueue } from "./pipeline/dead-letter.js";
import { pool } from "./pipeline/pool.js";
import type { WorkerConfig } from "./config.js";

export function createIngestionWorker(config: WorkerConfig): Worker<IngestionJob> {
  const connection = new Redis(config.redisUrl, {
    maxRetriesPerRequest: null
  });

  const idempotency = new PostgresIdempotencyStore(pool);
  const deadLetter = new DeadLetterQueue(connection);

  const worker = new Worker<IngestionJob>(
    QUEUE_NAMES.ingestion,
    async (job) => {
      const data = job.data;

      if (await idempotency.hasProcessed(data.deliveryId)) {
        console.log("[worker] duplicate delivery, skipping", { deliveryId: data.deliveryId });
        return;
      }

      if (data.source === "github") {
        await processGithubEvent(data);
      } else if (data.source === "slack" || data.source === "discord") {
        await processSlackEvent(data);
      } else {
        throw new Error(`Unsupported job source: ${String(data.source)}`);
      }

      await idempotency.markProcessed(data.deliveryId);
    },
    { connection, concurrency: config.concurrency }
  );

  worker.on("failed", (job, error) => {
    if (!job) return;
    const attempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < attempts) return;

    void deadLetter.push(job.data, error).catch((dlqError) => {
      console.error("[worker] failed to write to dead-letter queue", { deliveryId: job.data?.deliveryId, dlqError });
    });
  });

  return worker;
}
