import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkerConfig } from "./config.js";
import { createIngestionWorker } from "./worker.js";

// Explicit path, not cwd-based lookup — `pnpm --filter @aetherintel/worker
// dev` runs with cwd = apps/worker, but the shared .env lives at the repo
// root. Same issue fixed in apps/api/src/main.ts.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, "../../../.env") });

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
