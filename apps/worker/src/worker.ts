import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { processGithubEvent } from "./processors/github.js";
import { processSlackEvent } from "./processors/slack.js";

export function createIngestionWorker(redisUrl: string): Worker {
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null
  });

  return new Worker(
    "ingestion-events",
    async (job) => {
      const source = job.data?.source;

      if (source === "github") {
        await processGithubEvent(job.data.payload);
        return;
      }

      if (source === "slack" || source === "discord") {
        await processSlackEvent(job.data.payload);
        return;
      }

      throw new Error(`Unsupported job source: ${String(source)}`);
    },
    { connection }
  );
}
