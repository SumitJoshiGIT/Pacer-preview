export type Role = "admin" | "lead" | "developer";

export interface BusFactorModuleRisk {
  moduleId: string;
  moduleName: string;
  busFactor: number;
  ownerCount: number;
  riskLevel: "low" | "medium" | "high";
}

export interface DebtHeatmapPoint {
  moduleId: string;
  moduleName: string;
  churnScore: number;
  supportVolumeScore: number;
  zone: "green" | "yellow" | "red";
}

/** Enqueued by SlackWebhookController after signature verification, ack'd within Slack's 3s window; apps/worker's slack-query processor does the real retrieval + synthesis + chat.postMessage work. */
export interface SlackQueryJob {
  eventId: string;
  teamId: string;
  channelId: string;
  userId: string;
  question: string;
  threadTs: string; // event.ts — the message to reply in-thread to
}

export interface IngestionJob<TPayload = Record<string, unknown>> {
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
  payload: TPayload;
  receivedAt: string;
}
