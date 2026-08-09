import { config } from "dotenv";
import { loadWorkerConfig } from "./config.js";
import { createIngestionWorker } from "./worker.js";

// dotenv's default lookup (relative to process.cwd()) is enough here since
// `pnpm --filter @aetherintel/worker dev` and the Dockerfile's `node
// dist/index.js` both run with cwd = apps/worker, right where .env lives.
config();

const worker = createIngestionWorker(loadWorkerConfig());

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
