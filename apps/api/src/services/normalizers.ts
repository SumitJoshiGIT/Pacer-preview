type SupportedGithubEvent =
  | "push"
  | "pull_request"
  | "issues"
  | "issue_comment"
  | "pull_request_review"
  | "pull_request_review_comment"
  | "installation"
  | "installation_repositories";

export interface GithubNormalizedEvent {
  source: "github";
  eventType: SupportedGithubEvent;
  action: string | null;
  deliveryId: string;
  idempotencyKey: string;
  repositoryId: number | null;
  repositoryFullName: string | null;
  installationId: number | null;
  entityId: string | null;
  occurredAt: string;
  payload: unknown;
}

function extractEntityId(eventType: SupportedGithubEvent, payload: Record<string, unknown>): string | null {
  if (eventType === "push") {
    return typeof payload.after === "string" ? payload.after : null;
  }

  if (eventType === "pull_request") {
    const pullRequest = payload.pull_request;
    if (pullRequest && typeof pullRequest === "object") {
      const prNumber = (pullRequest as Record<string, unknown>).number;
      return typeof prNumber === "number" ? String(prNumber) : null;
    }
    return null;
  }

  if (eventType === "issues" || eventType === "issue_comment") {
    const issue = payload.issue;
    if (issue && typeof issue === "object") {
      const issueNumber = (issue as Record<string, unknown>).number;
      return typeof issueNumber === "number" ? String(issueNumber) : null;
    }
    return null;
  }

  if (eventType === "pull_request_review" || eventType === "pull_request_review_comment") {
    const review = payload.review;
    if (review && typeof review === "object") {
      const reviewId = (review as Record<string, unknown>).id;
      return typeof reviewId === "number" ? String(reviewId) : null;
    }
    return null;
  }

  return null;
}

export function normalizeGithubEvent(input: {
  eventTypeHeader: string;
  deliveryId: string;
  payload: unknown;
}): GithubNormalizedEvent | null {
  const supportedEvents: SupportedGithubEvent[] = [
    "push",
    "pull_request",
    "issues",
    "issue_comment",
    "pull_request_review",
    "pull_request_review_comment",
    "installation",
    "installation_repositories"
  ];

  if (!supportedEvents.includes(input.eventTypeHeader as SupportedGithubEvent)) {
    return null;
  }

  const eventType = input.eventTypeHeader as SupportedGithubEvent;
  const payload = (input.payload && typeof input.payload === "object"
    ? input.payload
    : {}) as Record<string, unknown>;

  const action = typeof payload.action === "string" ? payload.action : null;
  const repository = payload.repository;
  const installation = payload.installation;
  const repositoryId =
    repository && typeof repository === "object" && typeof (repository as Record<string, unknown>).id === "number"
      ? ((repository as Record<string, unknown>).id as number)
      : null;
  const repositoryFullName =
    repository && typeof repository === "object" && typeof (repository as Record<string, unknown>).full_name === "string"
      ? ((repository as Record<string, unknown>).full_name as string)
      : null;
  const installationId =
    installation && typeof installation === "object" && typeof (installation as Record<string, unknown>).id === "number"
      ? ((installation as Record<string, unknown>).id as number)
      : null;

  const entityId = extractEntityId(eventType, payload);
  const occurredAt = new Date().toISOString();
  const actionKey = action ?? "none";
  const entityKey = entityId ?? "none";
  const idempotencyKey = `github:${eventType}:${actionKey}:${input.deliveryId}:${entityKey}`;

  return {
    source: "github",
    eventType,
    action,
    deliveryId: input.deliveryId,
    idempotencyKey,
    repositoryId,
    repositoryFullName,
    installationId,
    entityId,
    occurredAt,
    payload: input.payload
  };
}
