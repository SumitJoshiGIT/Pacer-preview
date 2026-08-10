import { config } from "dotenv";
import { loadWorkerConfig } from "./config.js";
import { createIngestionWorker } from "./worker.js";
import { createDocsGenerationWorker } from "./docs-generation-worker.js";

// dotenv's default lookup (relative to process.cwd()) is enough here since
// `pnpm --filter @aetherintel/worker dev` and the Dockerfile's `node
// dist/index.js` both run with cwd = apps/worker, right where .env lives.
config();

const workerConfig = loadWorkerConfig();
const worker = createIngestionWorker(workerConfig);
const docsGenerationWorker = createDocsGenerationWorker(workerConfig);

worker.on("ready", () => {
  console.log("[worker] ingestion worker ready");
});

worker.on("completed", (job) => {
  console.log("[worker] job completed", { id: job.id, name: job.name });
});

worker.on("failed", (job, error) => {
  console.error("[worker] job failed", { id: job?.id, name: job?.name, error });
});

docsGenerationWorker.on("ready", () => {
  console.log("[worker] docs-generation worker ready");
});

const closeSignals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

for (const signal of closeSignals) {
  process.on(signal, async () => {
    await Promise.all([worker.close(), docsGenerationWorker.close()]);
    process.exit(0);
  });
}
