import type { FastifyInstance } from "fastify";
import { ingestionQueue } from "../queue.js";
import { sanitizePayload } from "../services/sanitizer.js";

interface IngestionJob {
  source: "github" | "slack" | "discord";
  eventType: string;
  tenantId: string;
  payload: unknown;
  receivedAt: string;
}

async function enqueueIngestionJob(job: IngestionJob): Promise<void> {
  await ingestionQueue.add(`ingest:${job.source}:${job.eventType}`, job, {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1000
    },
    removeOnComplete: 1000,
    removeOnFail: 5000
  });
}

export async function registerWebhookRoutes(app: FastifyInstance): Promise<void> {
  app.post("/webhooks/github", async (request, reply) => {
    const eventType = String(request.headers["x-github-event"] ?? "unknown");
    const tenantId = String(request.headers["x-tenant-id"] ?? "default");

    await enqueueIngestionJob({
      source: "github",
      eventType,
      tenantId,
      payload: sanitizePayload(request.body),
      receivedAt: new Date().toISOString()
    });

    return reply.code(202).send({ accepted: true });
  });

  app.post("/webhooks/slack", async (request, reply) => {
    const tenantId = String(request.headers["x-tenant-id"] ?? "default");

    await enqueueIngestionJob({
      source: "slack",
      eventType: "message",
      tenantId,
      payload: sanitizePayload(request.body),
      receivedAt: new Date().toISOString()
    });

    return reply.code(202).send({ accepted: true });
  });
}
