import { config } from "dotenv";
import { createIngestionWorker } from "./worker.js";

config();

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
const worker = createIngestionWorker(redisUrl);

worker.on("ready", () => {
  console.log("[worker] ingestion worker ready");
});

worker.on("completed", (job) => {
  console.log("[worker] job completed", { id: job.id, name: job.name });
});

worker.on("failed", (job, error) => {
  console.error("[worker] job failed", { id: job?.id, name: job?.name, error });
});

const closeSignals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

for (const signal of closeSignals) {
  process.on(signal, async () => {
    await worker.close();
    process.exit(0);
  });
}
