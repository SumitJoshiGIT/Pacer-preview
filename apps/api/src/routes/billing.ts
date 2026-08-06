import type { FastifyInstance } from "fastify";
import { env } from "../config.js";
import { verifyStripeSignature } from "../services/webhook-signature.js";

const supportedStripeEvents = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed"
]);

export async function registerBillingRoutes(app: FastifyInstance): Promise<void> {
  app.post("/webhooks/stripe", async (request, reply) => {
    const signatureHeader = request.headers["stripe-signature"];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;

    if (!verifyStripeSignature(request.body, signature, env.STRIPE_WEBHOOK_SECRET)) {
      request.log.warn({ route: "stripe-webhook" }, "Stripe signature verification failed");
      return reply.code(401).send({ accepted: false, reason: "invalid-signature" });
    }

    const payload =
      request.body && typeof request.body === "object" ? (request.body as Record<string, unknown>) : null;
    const eventType = typeof payload?.type === "string" ? payload.type : "unknown";

    if (!supportedStripeEvents.has(eventType)) {
      return reply.code(202).send({
        accepted: true,
        ignored: true,
        reason: "unsupported-event-type"
      });
    }

    request.log.info({ eventType }, "Stripe billing event accepted");
    return reply.code(202).send({ accepted: true });
  });

  app.get("/api/billing/summary", async () => ({
    planCode: "startup",
    subscriptionStatus: "trialing",
    limits: {
      repositoriesConnected: 5,
      indexingJobsPerMonth: 500,
      embeddingsPerMonth: 500_000
    },
    usage: {
      repositoriesConnected: 0,
      indexingJobsPerMonth: 0,
      embeddingsPerMonth: 0
    }
  }));
}
