import Fastify from "fastify";
import { env } from "./config.js";
import { queueConnection } from "./queue.js";
import { registerBillingRoutes } from "./routes/billing.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerWebhookRoutes } from "./routes/webhooks.js";

const app = Fastify({
  logger: true
});

await registerHealthRoutes(app);
await registerWebhookRoutes(app);
await registerBillingRoutes(app);

const closeSignals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

for (const signal of closeSignals) {
  process.on(signal, async () => {
    await app.close();
    await queueConnection.quit();
    process.exit(0);
  });
}

try {
  await app.listen({ port: env.API_PORT, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
