import { config } from "dotenv";

// dotenv's default lookup (relative to process.cwd()) is enough here since
// `pnpm --filter @aetherintel/worker dev` and the Dockerfile's `node
// dist/index.js` both run with cwd = apps/worker, right where .env lives.
config();

// Dynamic imports, run only after config() populates process.env: ESM
// hoists static imports ahead of this file's own top-level code, so a
// static import here would let modules that read process.env at import
// time (pipeline/pool.ts's `new Pool(...)`) see it still unset — this bit
// the `tsx watch` dev path specifically (silent SASL auth failures on every
// DB call), since the `-r dotenv/config` preload the Dockerfile/nohup path
// uses has no equivalent when tsx runs the file directly.
const { loadWorkerConfig } = await import("./config.js");
const { createIngestionWorker } = await import("./worker.js");
const { createDocsGenerationWorker } = await import("./docs-generation-worker.js");
const { createSlackQueryWorker } = await import("./slack-query-worker.js");

const workerConfig = loadWorkerConfig();
const worker = createIngestionWorker(workerConfig);
const docsGenerationWorker = createDocsGenerationWorker(workerConfig);
const slackQueryWorker = createSlackQueryWorker(workerConfig);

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

slackQueryWorker.on("ready", () => {
  console.log("[worker] slack-query worker ready");
});

slackQueryWorker.on("completed", (job) => {
  console.log("[worker] slack-query job completed", { id: job.id });
});

const closeSignals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

for (const signal of closeSignals) {
  process.on(signal, async () => {
    await Promise.all([worker.close(), docsGenerationWorker.close(), slackQueryWorker.close()]);
    process.exit(0);
  });
}
