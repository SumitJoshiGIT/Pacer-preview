interface GithubIngestionJob {
  eventType: string;
  action: string | null;
  deliveryId: string;
  repositoryFullName: string | null;
  entityId: string | null;
  payload: unknown;
}

function parseRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
}

async function processPushEvent(job: GithubIngestionJob): Promise<void> {
  const payload = parseRecord(job.payload);
  const ref = typeof payload.ref === "string" ? payload.ref : "unknown";
  const before = typeof payload.before === "string" ? payload.before : "unknown";
  const after = typeof payload.after === "string" ? payload.after : "unknown";

  console.log("[worker][github] push event accepted", {
    deliveryId: job.deliveryId,
    repository: job.repositoryFullName,
    ref,
    before,
    after
  });

  // Boilerplate processing outline:
  // 1) Resolve commit range.
  // 2) Fetch changed files for the range.
  // 3) Compute deterministic hashes/metrics and graph delta.
  // 4) Upsert embedding payload references for changed entities.
}

async function processPullRequestEvent(job: GithubIngestionJob): Promise<void> {
  const payload = parseRecord(job.payload);
  const pullRequest =
    payload.pull_request && typeof payload.pull_request === "object"
      ? (payload.pull_request as Record<string, unknown>)
      : {};
  const head =
    pullRequest.head && typeof pullRequest.head === "object" ? (pullRequest.head as Record<string, unknown>) : {};
  const base =
    pullRequest.base && typeof pullRequest.base === "object" ? (pullRequest.base as Record<string, unknown>) : {};

  const headSha = typeof head.sha === "string" ? head.sha : null;
  const baseSha = typeof base.sha === "string" ? base.sha : null;

  console.log("[worker][github] pull_request event accepted", {
    deliveryId: job.deliveryId,
    repository: job.repositoryFullName,
    action: job.action,
    pr: job.entityId,
    baseSha,
    headSha
  });

  if (job.action === "synchronize" && headSha) {
    console.log("[worker][github] scheduling PR code-delta processing", {
      deliveryId: job.deliveryId,
      pr: job.entityId,
      headSha
    });
  }
}

async function processIssueLikeEvent(job: GithubIngestionJob): Promise<void> {
  console.log("[worker][github] issue/discussion event accepted", {
    deliveryId: job.deliveryId,
    repository: job.repositoryFullName,
    eventType: job.eventType,
    action: job.action,
    entityId: job.entityId
  });
}

export async function processGithubEvent(job: GithubIngestionJob): Promise<void> {
  if (job.eventType === "push") {
    await processPushEvent(job);
    return;
  }

  if (job.eventType === "pull_request") {
    await processPullRequestEvent(job);
    return;
  }

  if (
    job.eventType === "issues" ||
    job.eventType === "issue_comment" ||
    job.eventType === "pull_request_review" ||
    job.eventType === "pull_request_review_comment" ||
    job.eventType === "installation" ||
    job.eventType === "installation_repositories"
  ) {
    await processIssueLikeEvent(job);
    return;
  }

  throw new Error(`Unsupported GitHub event type: ${job.eventType}`);
}
