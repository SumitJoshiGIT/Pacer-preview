import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { processGithubEvent } from "./processors/github.js";
import { processSlackEvent } from "./processors/slack.js";

interface IngestionJob {
  source: "github" | "slack" | "discord";
  eventType: string;
  action: string | null;
  tenantId: string;
  deliveryId: string;
  idempotencyKey: string;
  repositoryId: number | null;
  repositoryFullName: string | null;
  installationId: number | null;
  entityId: string | null;
  payload: unknown;
  receivedAt: string;
}

export function createIngestionWorker(redisUrl: string): Worker {
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null
  });

  return new Worker(
    "ingestion-events",
    async (job) => {
      const data = job.data as IngestionJob;
      const source = data.source;

      if (source === "github") {
        await processGithubEvent({
          eventType: data.eventType,
          action: data.action,
          deliveryId: data.deliveryId,
          repositoryFullName: data.repositoryFullName,
          entityId: data.entityId,
          payload: data.payload
        });
        return;
      }

      if (source === "slack" || source === "discord") {
        await processSlackEvent(data.payload);
        return;
      }

      throw new Error(`Unsupported job source: ${String(source)}`);
    },
    { connection }
  );
}
