import { Queue } from "bullmq";
import { Redis } from "ioredis";

const QUEUE_NAME = "ingestion-events";

export const queueConnection = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null
});

export const ingestionQueue = new Queue(QUEUE_NAME, {
  connection: queueConnection
});

export { QUEUE_NAME };
