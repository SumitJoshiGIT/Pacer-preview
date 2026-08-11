import type { IngestionJob } from "@aetherintel/shared";
import { GraphStore } from "../pipeline/graph-store.js";
import { EmbeddingPipeline, computeEmbeddingId } from "../pipeline/embeddings.js";
import { RepositoryResolver } from "../pipeline/repository-resolver.js";
import { pool } from "../pipeline/pool.js";

type GithubIngestionJob = IngestionJob;

const graphStore = new GraphStore(pool);
const embeddings = new EmbeddingPipeline();
const repositoryResolver = new RepositoryResolver(pool);

function parseRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
}

async function processPushEvent(job: GithubIngestionJob, repositoryId: string): Promise<void> {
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

  // TODO: fetch the changed-file diff for (before, after) via the GitHub API client
  // once repo access tokens are wired up (System Design §16, item 5).

  const { commitTreeId } = await graphStore.upsertCommitTree({
    repositoryId,
    commitSha: after,
    parentSha: before === "0000000000000000000000000000000000000000" ? null : before
  });

  // TODO: replace this placeholder node with one per changed file/symbol once the
  // diff + hash/metrics computation above is implemented.
  await graphStore.upsertTreeNodes([
    {
      commitTreeId,
      nodeType: "file",
      path: ref,
      nodeHash: after,
      embeddingId: computeEmbeddingId({
        repoId: repositoryId,
        commitSha: after,
        filePath: ref,
        nodeHash: after,
        sourceType: "code"
      })
    }
  ]);
}

async function processPullRequestEvent(job: GithubIngestionJob, repositoryId: string): Promise<void> {
  const payload = parseRecord(job.payload);
  const pullRequest = parseRecord(payload.pull_request);
  const head = parseRecord(pullRequest.head);
  const base = parseRecord(pullRequest.base);

  const headSha = typeof head.sha === "string" ? head.sha : null;
  const baseSha = typeof base.sha === "string" ? base.sha : null;
  const title = typeof pullRequest.title === "string" ? pullRequest.title : "";
  const body = typeof pullRequest.body === "string" ? pullRequest.body : "";

  console.log("[worker][github] pull_request event accepted", {
    deliveryId: job.deliveryId,
    repository: job.repositoryFullName,
    action: job.action,
    pr: job.entityId,
    baseSha,
    headSha
  });

  // Per the event matrix in GitHub Integration: recompute the code graph only when
  // head.sha changes; always embed title/body regardless of action.
  if (job.action === "synchronize" && headSha) {
    await graphStore.upsertCommitTree({
      repositoryId,
      commitSha: headSha,
      parentSha: baseSha
    });
  }

  await embeddings.upsert([
    {
      embeddingId: computeEmbeddingId({
        repoId: repositoryId,
        commitSha: headSha ?? "unknown",
        filePath: `pr/${job.entityId ?? "unknown"}`,
        nodeHash: job.deliveryId,
        sourceType: "pr"
      }),
      repoId: repositoryId,
      sourceType: "pr",
      metadata: { repo: job.repositoryFullName, pr: job.entityId, action: job.action },
      text: `${title}\n\n${body}`
    }
  ]);
}

/**
 * Pulls embeddable text straight out of the webhook payload — GitHub sends
 * it inline for all four of these event types, no API call needed.
 */
function extractIssueLikeText(job: GithubIngestionJob): string | undefined {
  const payload = parseRecord(job.payload);
  switch (job.eventType) {
    case "issues": {
      const issue = parseRecord(payload.issue);
      const title = typeof issue.title === "string" ? issue.title : "";
      const body = typeof issue.body === "string" ? issue.body : "";
      const text = `${title}\n\n${body}`.trim();
      return text.length > 0 ? text : undefined;
    }
    case "issue_comment":
    case "pull_request_review_comment": {
      const comment = parseRecord(payload.comment);
      return typeof comment.body === "string" && comment.body.length > 0 ? comment.body : undefined;
    }
    case "pull_request_review": {
      const review = parseRecord(payload.review);
      return typeof review.body === "string" && review.body.length > 0 ? review.body : undefined;
    }
    default:
      return undefined;
  }
}

async function processIssueLikeEvent(job: GithubIngestionJob, repositoryId: string): Promise<void> {
  console.log("[worker][github] issue/discussion event accepted", {
    deliveryId: job.deliveryId,
    repository: job.repositoryFullName,
    eventType: job.eventType,
    action: job.action,
    entityId: job.entityId
  });

  const sourceType = job.eventType === "issues" ? "issue" : job.eventType.includes("review") ? "review" : "comment";

  await embeddings.upsert([
    {
      embeddingId: computeEmbeddingId({
        repoId: repositoryId,
        commitSha: "n/a",
        filePath: `${job.eventType}/${job.entityId ?? "unknown"}`,
        nodeHash: job.deliveryId,
        sourceType
      }),
      repoId: repositoryId,
      sourceType,
      metadata: { repo: job.repositoryFullName, eventType: job.eventType, action: job.action, entityId: job.entityId },
      text: extractIssueLikeText(job)
    }
  ]);
}

export async function processGithubEvent(job: GithubIngestionJob): Promise<void> {
  // installation / installation_repositories are allowlist-sync events —
  // apps/api's GithubService.syncInstallationRepos already owns caching
  // available_repos for them. They carry no discussion/code text to embed
  // and may be installation-scoped rather than tied to one connected repo
  // (job.repositoryId can be null), so they never reach resolveRepositoryId
  // or the embedding-shaped processIssueLikeEvent at all.
  if (job.eventType === "installation" || job.eventType === "installation_repositories") {
    console.log("[worker][github] installation event acknowledged (no graph/embedding work)", {
      deliveryId: job.deliveryId,
      eventType: job.eventType,
      installationId: job.installationId
    });
    return;
  }

  const repositoryId = await repositoryResolver.resolveRepositoryId(job.repositoryId);
  if (repositoryId === null) {
    console.warn("[worker][github] no connected repositories row for this event; skipping", {
      deliveryId: job.deliveryId,
      eventType: job.eventType,
      githubRepoId: job.repositoryId,
      repositoryFullName: job.repositoryFullName
    });
    return;
  }

  if (job.eventType === "push") {
    await processPushEvent(job, repositoryId);
    return;
  }

  if (job.eventType === "pull_request") {
    await processPullRequestEvent(job, repositoryId);
    return;
  }

  if (
    job.eventType === "issues" ||
    job.eventType === "issue_comment" ||
    job.eventType === "pull_request_review" ||
    job.eventType === "pull_request_review_comment"
  ) {
    await processIssueLikeEvent(job, repositoryId);
    return;
  }

  throw new Error(`Unsupported GitHub event type: ${job.eventType}`);
}
