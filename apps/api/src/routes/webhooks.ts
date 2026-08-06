import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { ingestionQueue } from "../queue.js";
import { normalizeGithubEvent } from "../services/normalizers.js";
import { sanitizePayload } from "../services/sanitizer.js";
import { verifyGithubSignature } from "../services/webhook-signature.js";
import { env } from "../config.js";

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

async function enqueueIngestionJob(job: IngestionJob): Promise<void> {
  await ingestionQueue.add(`ingest:${job.source}:${job.eventType}`, job, {
    jobId: job.idempotencyKey,
    attempts: 5,
    backoff: {
      type: "exponential",
      delay: 1_000
    },
    removeOnComplete: 1_000,
    removeOnFail: 5_000
  });
}

function readHeaderValue(header: string | string[] | undefined): string | undefined {
  if (!header) {
    return undefined;
  }

  return Array.isArray(header) ? header[0] : header;
}

export async function registerWebhookRoutes(app: FastifyInstance): Promise<void> {
  app.post("/webhooks/github", async (request, reply) => {
    const eventTypeHeader = readHeaderValue(request.headers["x-github-event"]) ?? "unknown";
    const deliveryId = readHeaderValue(request.headers["x-github-delivery"]) ?? crypto.randomUUID();
    const signature = readHeaderValue(request.headers["x-hub-signature-256"]);
    const tenantId = readHeaderValue(request.headers["x-tenant-id"]) ?? "default";

    if (!verifyGithubSignature(request.body, signature, env.GITHUB_WEBHOOK_SECRET)) {
      request.log.warn({ eventTypeHeader, deliveryId }, "GitHub signature verification failed");
      return reply.code(401).send({ accepted: false, reason: "invalid-signature" });
    }

    const normalizedEvent = normalizeGithubEvent({
      eventTypeHeader,
      deliveryId,
      payload: sanitizePayload(request.body)
    });

    if (!normalizedEvent) {
      return reply.code(202).send({
        accepted: true,
        ignored: true,
        reason: "unsupported-event-type"
      });
    }

    await enqueueIngestionJob({
      source: "github",
      eventType: normalizedEvent.eventType,
      action: normalizedEvent.action,
      tenantId,
      deliveryId: normalizedEvent.deliveryId,
      idempotencyKey: normalizedEvent.idempotencyKey,
      repositoryId: normalizedEvent.repositoryId,
      repositoryFullName: normalizedEvent.repositoryFullName,
      installationId: normalizedEvent.installationId,
      entityId: normalizedEvent.entityId,
      payload: normalizedEvent.payload,
      receivedAt: normalizedEvent.occurredAt
    });

    return reply.code(202).send({ accepted: true, deliveryId });
  });

  app.post("/webhooks/slack", async (request, reply) => {
    const tenantId = readHeaderValue(request.headers["x-tenant-id"]) ?? "default";
    const deliveryId = readHeaderValue(request.headers["x-slack-request-timestamp"]) ?? crypto.randomUUID();

    await enqueueIngestionJob({
      source: "slack",
      eventType: "message",
      action: null,
      tenantId,
      deliveryId,
      idempotencyKey: `slack:message:${deliveryId}:${tenantId}`,
      repositoryId: null,
      repositoryFullName: null,
      installationId: null,
      entityId: null,
      payload: sanitizePayload(request.body),
      receivedAt: new Date().toISOString()
    });

    return reply.code(202).send({ accepted: true });
  });
}
