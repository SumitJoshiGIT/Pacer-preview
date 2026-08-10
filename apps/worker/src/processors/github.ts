import type { IngestionJob } from "@aetherintel/shared";
import { GraphStore } from "../pipeline/graph-store.js";
import { EmbeddingPipeline, computeEmbeddingId } from "../pipeline/embeddings.js";

type GithubIngestionJob = IngestionJob;

const graphStore = new GraphStore();
const embeddings = new EmbeddingPipeline();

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

  // TODO: fetch the changed-file diff for (before, after) via the GitHub API client
  // once repo access tokens are wired up (System Design §16, item 5).

  const { commitTreeId } = await graphStore.upsertCommitTree({
    repositoryId: job.repositoryFullName ?? "unknown",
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
        repoId: job.repositoryFullName ?? "unknown",
        commitSha: after,
        filePath: ref,
        nodeHash: after,
        sourceType: "code"
      })
    }
  ]);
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
      repositoryId: job.repositoryFullName ?? "unknown",
      commitSha: headSha,
      parentSha: baseSha
    });
  }

  await embeddings.upsert([
    {
      embeddingId: computeEmbeddingId({
        repoId: job.repositoryFullName ?? "unknown",
        commitSha: headSha ?? "unknown",
        filePath: `pr/${job.entityId ?? "unknown"}`,
        nodeHash: job.deliveryId,
        sourceType: "pr"
      }),
      // TODO(repo-uuid-resolution): repositoryFullName, not the repositories.id
      // UUID the schema expects — see EmbeddingInput.repoId's own TODO.
      repoId: job.repositoryFullName ?? "unknown",
      sourceType: "pr",
      metadata: { repo: job.repositoryFullName, pr: job.entityId, action: job.action },
      text: `${title}\n\n${body}`
    }
  ]);
}

async function processIssueLikeEvent(job: GithubIngestionJob): Promise<void> {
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
        repoId: job.repositoryFullName ?? "unknown",
        commitSha: "n/a",
        filePath: `${job.eventType}/${job.entityId ?? "unknown"}`,
        nodeHash: job.deliveryId,
        sourceType
      }),
      // TODO(repo-uuid-resolution): see EmbeddingInput.repoId's own TODO.
      repoId: job.repositoryFullName ?? "unknown",
      sourceType,
      metadata: { repo: job.repositoryFullName, eventType: job.eventType, action: job.action, entityId: job.entityId }
      // NOTE: no `text` here — this call site has never gathered the
      // issue/comment/review body (pre-existing gap, not introduced by this
      // pass). upsert() will skip-and-warn on it rather than fail the batch.
    }
  ]);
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
