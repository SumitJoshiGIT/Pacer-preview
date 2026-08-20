import { createHash } from "node:crypto";
import { getFileContent, getPushChangedFiles, getPullRequestChangedFiles, type ChangedFile, type IngestionJob } from "@aetherintel/shared";
import { GraphStore, type TreeNodeInput, type DiscussionInput, type DependencyEdgeInput } from "../pipeline/graph-store.js";
import { extractImportSpecifiers, resolveImportCandidates, isParseableSourceFile } from "../pipeline/import-extractor.js";
import { extractTopLevelSymbols, extractNamedImports, spanReferencesName, type ExtractedSymbol } from "../pipeline/symbol-extractor.js";
import { EmbeddingPipeline, computeEmbeddingId } from "../pipeline/embeddings.js";
import { RepositoryResolver } from "../pipeline/repository-resolver.js";
import { pool } from "../pipeline/pool.js";
import type { IngestionNotificationIntent } from "../pipeline/notifier.js";

type GithubIngestionJob = IngestionJob;

const graphStore = new GraphStore(pool);
const embeddings = new EmbeddingPipeline();
const repositoryResolver = new RepositoryResolver(pool);

const ZERO_SHA = "0000000000000000000000000000000000000000";

function parseRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
}

function splitOwnerRepo(fullName: string | null): [string, string] | null {
  if (!fullName) return null;
  const [owner, repo] = fullName.split("/");
  return owner && repo ? [owner, repo] : null;
}

interface CommitAuthor {
  name: string | null;
  email: string | null;
}

/** GitHub's push payload includes the top commit's real author inline — no API call needed. */
function extractPushAuthor(payload: Record<string, unknown>): CommitAuthor {
  const headCommit = parseRecord(payload.head_commit);
  const author = parseRecord(headCommit.author);
  return {
    name: typeof author.name === "string" ? author.name : null,
    email: typeof author.email === "string" ? author.email : null
  };
}

function toTreeNodeInput(commitTreeId: string, repositoryId: string, commitSha: string, file: ChangedFile): TreeNodeInput {
  return {
    commitTreeId,
    nodeType: "file",
    path: file.path,
    nodeHash: file.blobSha,
    metrics: {
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      changes: file.changes,
      ...(file.previousPath ? { previousPath: file.previousPath } : {})
    },
    embeddingId: computeEmbeddingId({
      repoId: repositoryId,
      commitSha,
      filePath: file.path,
      nodeHash: file.blobSha,
      sourceType: "code"
    })
  };
}

/**
 * No per-symbol blob exists to hash (GitHub doesn't expose sub-blob
 * hashes for a line range), so this hashes the containing file's blob sha
 * together with the symbol's identity and span — changes whenever the
 * file's content changes or the symbol moves, same "dedup key" role
 * tree_nodes.node_hash plays for files.
 */
function toSymbolNodeInput(
  commitTreeId: string,
  repositoryId: string,
  commitSha: string,
  file: ChangedFile,
  symbol: ExtractedSymbol
): TreeNodeInput {
  const nodeHash = createHash("sha256")
    .update(`${file.blobSha}:${symbol.name}:${symbol.startLine}-${symbol.endLine}`)
    .digest("hex");
  return {
    commitTreeId,
    nodeType: "symbol",
    path: file.path,
    symbolName: symbol.name,
    nodeHash,
    metrics: { kind: symbol.kind, startLine: symbol.startLine, endLine: symbol.endLine },
    embeddingId: computeEmbeddingId({
      repoId: repositoryId,
      commitSha,
      filePath: `${file.path}#${symbol.name}`,
      nodeHash,
      sourceType: "code"
    })
  };
}

/**
 * One GitHub API call (blob fetch) per parseable changed file, shared by
 * both import-edge and symbol extraction below so each file's content is
 * only ever fetched once — a real rate-limit cost, accepted as the
 * tradeoff for not storing raw code (Chapter 8). A single file's
 * fetch failure is logged and skipped, never aborts the rest of the push.
 */
async function fetchParseableContents(
  installationId: number,
  owner: string,
  repo: string,
  changedFiles: ChangedFile[]
): Promise<Map<string, string>> {
  const contentByPath = new Map<string, string>();
  for (const file of changedFiles) {
    if (file.status === "removed" || !isParseableSourceFile(file.path)) continue;
    try {
      const content = await getFileContent(installationId, owner, repo, file.blobSha);
      if (content !== null) contentByPath.set(file.path, content);
    } catch (err) {
      console.warn("[worker][github] file content fetch failed — skipping", {
        path: file.path,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }
  return contentByPath;
}

/**
 * Top-level function/class symbols per changed file — pure, no DB access,
 * so it can run before the symbol tree_nodes exist (they're written
 * together with file nodes in one upsertTreeNodes call; see
 * processPushEvent). Symbol-to-symbol "uses" edges are resolved
 * separately, after that write, by resolveGraphEdges below.
 */
function extractSymbolsByPath(changedFiles: ChangedFile[], contentByPath: Map<string, string>): Map<string, ExtractedSymbol[]> {
  const symbolsByPath = new Map<string, ExtractedSymbol[]>();
  for (const file of changedFiles) {
    const content = contentByPath.get(file.path);
    if (content === undefined) continue;
    symbolsByPath.set(file.path, extractTopLevelSymbols(content));
  }
  return symbolsByPath;
}

/**
 * Best-effort file-to-file "imports" edges plus symbol-to-symbol "uses"
 * edges — regex-based (pipeline/import-extractor.ts,
 * pipeline/symbol-extractor.ts), relative-imports-only, not a real module
 * resolver or AST. Requires file and symbol tree_nodes for this commit to
 * already exist (findTreeNodeId/findSymbolNodeId look them up), so this
 * only ever runs after processPushEvent's combined upsertTreeNodes call.
 *
 * "uses" edges only connect when a symbol's own name AND the local import
 * binding name it references both resolve to an actual symbol node — a
 * renamed import (`import { helper as h }`) is matched by generating code
 * against the local name `h`, which won't match the target file's real
 * export name `helper`; that edge is silently skipped rather than
 * guessed at, a known, accepted gap of this regex-first approach (see
 * pipeline/symbol-extractor.ts).
 *
 * Push-triggered only (not wired into processPullRequestEvent) — a merged
 * PR always eventually produces a push to main, which extracts edges then;
 * extracting on every PR synchronize too was judged not worth the doubled
 * API cost for this first slice.
 */
async function resolveGraphEdges(
  repositoryId: string,
  commitSha: string,
  changedFiles: ChangedFile[],
  contentByPath: Map<string, string>,
  symbolsByPath: Map<string, ExtractedSymbol[]>
): Promise<DependencyEdgeInput[]> {
  const edges: DependencyEdgeInput[] = [];

  for (const file of changedFiles) {
    const content = contentByPath.get(file.path);
    if (content === undefined) continue;

    try {
      const specifiers = extractImportSpecifiers(content);
      const fromFileNodeId = specifiers.length > 0 ? await graphStore.findTreeNodeId(repositoryId, commitSha, file.path) : null;
      if (fromFileNodeId) {
        for (const specifier of specifiers) {
          for (const candidate of resolveImportCandidates(file.path, specifier)) {
            const toNodeId = await graphStore.findTreeNodeId(repositoryId, commitSha, candidate);
            if (toNodeId) {
              edges.push({ fromNodeId: fromFileNodeId, toNodeId, edgeType: "imports" });
              break;
            }
          }
        }
      }

      const symbols = symbolsByPath.get(file.path) ?? [];
      if (symbols.length === 0) continue;
      const namedImports = extractNamedImports(content);
      if (namedImports.length === 0) continue;
      const lines = content.split("\n");

      for (const symbol of symbols) {
        const fromSymbolNodeId = await graphStore.findSymbolNodeId(repositoryId, commitSha, file.path, symbol.name);
        if (!fromSymbolNodeId) continue;

        for (const namedImport of namedImports) {
          for (const localName of namedImport.names) {
            if (!spanReferencesName(lines, symbol, localName)) continue;
            for (const candidate of resolveImportCandidates(file.path, namedImport.specifier)) {
              const toSymbolNodeId = await graphStore.findSymbolNodeId(repositoryId, commitSha, candidate, localName);
              if (toSymbolNodeId) {
                edges.push({ fromNodeId: fromSymbolNodeId, toNodeId: toSymbolNodeId, edgeType: "uses", label: localName });
                break;
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn("[worker][github] graph-edge extraction failed for file — skipping", {
        path: file.path,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }

  return edges;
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

  const isBranchDeletion = after === ZERO_SHA;
  if (isBranchDeletion) {
    // Branch deletion also fires a push event (before = last real commit,
    // after = all-zeros) — there's no "after" state to create a commit_tree
    // for, let alone diff. Nothing to do here; the deleted branch's last
    // real commit_tree/tree_nodes rows are left as historical record.
    console.log("[worker][github] branch-deletion push — no commit to record", {
      deliveryId: job.deliveryId,
      ref,
      before
    });
    return;
  }

  const isBranchCreation = before === ZERO_SHA;
  const headCommit = parseRecord(payload.head_commit);
  const author = extractPushAuthor(payload);
  const { commitTreeId } = await graphStore.upsertCommitTree({
    repositoryId,
    commitSha: after,
    parentSha: isBranchCreation ? null : before,
    authoredAt: typeof headCommit.timestamp === "string" ? headCommit.timestamp : undefined,
    authorName: author.name,
    authorEmail: author.email
  });

  if (isBranchCreation) {
    // No prior state to diff against — a full initial-tree listing is a
    // materially different (and larger) operation than diffing two known
    // commits, out of scope here. The next real push on this branch will
    // diff normally and populate real nodes.
    console.log("[worker][github] branch-creation push — skipping file diff (no prior state)", {
      deliveryId: job.deliveryId,
      ref
    });
    return;
  }

  if (job.installationId === null) {
    console.warn("[worker][github] push event has no installationId — skipping file diff", {
      deliveryId: job.deliveryId,
      repository: job.repositoryFullName
    });
    return;
  }

  const ownerRepo = splitOwnerRepo(job.repositoryFullName);
  if (!ownerRepo) {
    console.warn("[worker][github] push event missing owner/repo — skipping file diff", {
      deliveryId: job.deliveryId,
      repositoryFullName: job.repositoryFullName
    });
    return;
  }

  const [owner, repo] = ownerRepo;
  const changedFiles = await getPushChangedFiles(job.installationId, owner, repo, before, after);
  const fileNodeInputs = changedFiles.map((file) => toTreeNodeInput(commitTreeId, repositoryId, after, file));

  // Content is fetched once per file and reused for both symbol extraction
  // (below, before the write) and edge resolution (after it) — see
  // fetchParseableContents' own comment for why.
  const contentByPath = await fetchParseableContents(job.installationId, owner, repo, changedFiles);
  const symbolsByPath = extractSymbolsByPath(changedFiles, contentByPath);
  const symbolNodeInputs = changedFiles.flatMap((file) =>
    (symbolsByPath.get(file.path) ?? []).map((symbol) => toSymbolNodeInput(commitTreeId, repositoryId, after, file, symbol))
  );

  // File and symbol nodes for this commit must land in the same
  // upsertTreeNodes call — it deletes the full existing set for this
  // commit_tree_id before inserting, so a second call would wipe out the
  // first's rows instead of adding to them.
  await graphStore.upsertTreeNodes([...fileNodeInputs, ...symbolNodeInputs]);

  const edges = await resolveGraphEdges(repositoryId, after, changedFiles, contentByPath, symbolsByPath);
  await graphStore.upsertDependencyEdges(edges);
}

function buildPushNotificationIntent(job: GithubIngestionJob, repositoryId: string): IngestionNotificationIntent | null {
  const payload = parseRecord(job.payload);
  const after = typeof payload.after === "string" ? payload.after : null;
  if (after === ZERO_SHA) {
    // Branch deletion — nothing was actually processed, don't notify.
    return null;
  }

  const ref = typeof payload.ref === "string" ? payload.ref : "";
  const branch = ref.replace(/^refs\/heads\//, "") || "a branch";
  const commits = Array.isArray(payload.commits) ? payload.commits.length : undefined;
  const repoName = job.repositoryFullName ?? "a connected repository";

  return {
    repositoryId,
    title: "New commits pushed",
    message:
      commits !== undefined
        ? `${commits} commit${commits === 1 ? "" : "s"} pushed to ${repoName} on ${branch}.`
        : `New commits pushed to ${repoName} on ${branch}.`
  };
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

  // Recompute the code graph on "opened" (a fresh PR's diff IS its changed-files
  // list — no reason to wait for a synchronize) and on "synchronize" (head.sha
  // changed). Every other action (labeled, closed, review_requested, ...) is
  // metadata churn with no new diff to fetch.
  if ((job.action === "opened" || job.action === "synchronize") && headSha) {
    // No per-commit author is available in the PR webhook payload itself
    // (that requires a separate commits-list API call) — pull_request.user
    // is a best-effort proxy (the PR's opener), not necessarily who
    // authored this specific commit. updated_at is used the same way, as an
    // approximate authored_at. Both are clearly named so this doesn't read
    // as more precise than it is.
    const prUser = parseRecord(pullRequest.user);
    const { commitTreeId } = await graphStore.upsertCommitTree({
      repositoryId,
      commitSha: headSha,
      parentSha: baseSha,
      authoredAt: typeof pullRequest.updated_at === "string" ? pullRequest.updated_at : undefined,
      authorName: typeof prUser.login === "string" ? prUser.login : null,
      authorEmail: null
    });

    if (job.installationId !== null && typeof pullRequest.number === "number") {
      const ownerRepo = splitOwnerRepo(job.repositoryFullName);
      if (ownerRepo) {
        const [owner, repo] = ownerRepo;
        const changedFiles = await getPullRequestChangedFiles(job.installationId, owner, repo, pullRequest.number);
        await graphStore.upsertTreeNodes(
          changedFiles.map((file) => toTreeNodeInput(commitTreeId, repositoryId, headSha, file))
        );
      }
    }
  }

  if (process.env.VOYAGE_API_KEY || process.env.MOCK_EMBEDDINGS === "true") {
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
  } else {
    console.log("[worker][github] embeddings deferred (no VOYAGE_API_KEY) — skipping PR title/body upsert", {
      deliveryId: job.deliveryId,
      pr: job.entityId
    });
  }
}

function buildPullRequestNotificationIntent(
  job: GithubIngestionJob,
  repositoryId: string
): IngestionNotificationIntent | null {
  if (job.action !== "opened" && job.action !== "synchronize") {
    return null;
  }
  const payload = parseRecord(job.payload);
  const pullRequest = parseRecord(payload.pull_request);
  const title = typeof pullRequest.title === "string" ? pullRequest.title : `PR #${job.entityId ?? "?"}`;
  const repoName = job.repositoryFullName ?? "a connected repository";

  return job.action === "opened"
    ? { repositoryId, title: "New pull request opened", message: `#${job.entityId ?? "?"} "${title}" opened in ${repoName}.` }
    : { repositoryId, title: "Pull request updated", message: `New commits pushed to #${job.entityId ?? "?"} "${title}" in ${repoName}.` };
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

/**
 * FR-5.1 (Chapter 16 Design 1) — anchors a review comment to the code
 * section it's actually about. Only pull_request_review_comment carries a
 * real path/line: issue_comment and pull_request_review are conversation-
 * level, with nothing to anchor to. Runs unconditionally (no VOYAGE_API_KEY
 * gate) — this is structural graph data, not an LLM call, same reasoning
 * that keeps toTreeNodeInput's embeddingId computation ungated elsewhere in
 * this file.
 */
async function processReviewCommentDiscussion(job: GithubIngestionJob, repositoryId: string, embeddingId: string): Promise<void> {
  const payload = parseRecord(job.payload);
  const comment = parseRecord(payload.comment);
  const pullRequest = parseRecord(payload.pull_request);
  const head = parseRecord(pullRequest.head);

  const path = typeof comment.path === "string" ? comment.path : null;
  const headSha = typeof head.sha === "string" ? head.sha : null;
  const externalId = typeof comment.id === "number" ? String(comment.id) : null;

  if (!path || !headSha || !externalId) {
    console.warn("[worker][github] review comment missing path/head sha/id — skipping discussion anchor", {
      deliveryId: job.deliveryId
    });
    return;
  }

  // embeddingId is computed once by the caller (processIssueLikeEvent) and
  // passed in here, rather than computed independently — this discussion
  // anchor and the embeddings row for the same review comment must share one
  // real id, or graph traversal can never join them back together.
  const treeNodeId = await graphStore.findTreeNodeId(repositoryId, headSha, path);
  if (!treeNodeId) {
    console.warn("[worker][github] no tree_node found for review comment's path — skipping discussion anchor", {
      deliveryId: job.deliveryId,
      path,
      headSha
    });
    return;
  }

  const user = parseRecord(comment.user);
  const hunkStartLine = typeof comment.start_line === "number" ? comment.start_line : typeof comment.line === "number" ? comment.line : null;
  const hunkEndLine = typeof comment.line === "number" ? comment.line : null;

  const discussion: DiscussionInput = {
    treeNodeId,
    source: "review_comment",
    externalId,
    hunkStartLine,
    hunkEndLine,
    authorName: typeof user.login === "string" ? user.login : null,
    authorEmail: null,
    embeddingId
  };
  await graphStore.insertDiscussion(discussion);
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
  // Computed once, up front, so processReviewCommentDiscussion's discussion
  // anchor and the embeddings row below always share one real id — they used
  // to be computed independently and could never join back together.
  const embeddingId = computeEmbeddingId({
    repoId: repositoryId,
    commitSha: "n/a",
    filePath: `${job.eventType}/${job.entityId ?? "unknown"}`,
    nodeHash: job.deliveryId,
    sourceType
  });

  if (job.eventType === "pull_request_review_comment") {
    await processReviewCommentDiscussion(job, repositoryId, embeddingId);
  }

  if (!process.env.VOYAGE_API_KEY && process.env.MOCK_EMBEDDINGS !== "true") {
    // This function exists only to embed discussion text — with neither a
    // real key nor mock mode configured there's nothing else useful to do
    // with it right now.
    console.log("[worker][github] embeddings deferred (no VOYAGE_API_KEY) — skipping", {
      deliveryId: job.deliveryId,
      eventType: job.eventType
    });
    return;
  }

  await embeddings.upsert([
    {
      embeddingId,
      repoId: repositoryId,
      sourceType,
      metadata: { repo: job.repositoryFullName, eventType: job.eventType, action: job.action, entityId: job.entityId },
      text: extractIssueLikeText(job)
    }
  ]);
}

export async function processGithubEvent(job: GithubIngestionJob): Promise<IngestionNotificationIntent | null> {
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
    return null;
  }

  if (job.eventType === "create" || job.eventType === "delete") {
    // GitHub's lightweight ref-lifecycle events for branch/tag creation and
    // deletion, sent alongside (not instead of) the corresponding `push`
    // event — which already covers both cases via before/after zero-SHA in
    // processPushEvent, with real graph writes. These carry no diff data of
    // their own (just ref/ref_type), so there's nothing left to do here.
    console.log("[worker][github] ref lifecycle event acknowledged (no graph/embedding work)", {
      deliveryId: job.deliveryId,
      eventType: job.eventType,
      repositoryFullName: job.repositoryFullName
    });
    return null;
  }

  const repositoryId = await repositoryResolver.resolveRepositoryId(job.repositoryId);
  if (repositoryId === null) {
    console.warn("[worker][github] no connected repositories row for this event; skipping", {
      deliveryId: job.deliveryId,
      eventType: job.eventType,
      githubRepoId: job.repositoryId,
      repositoryFullName: job.repositoryFullName
    });
    return null;
  }

  if (job.eventType === "push") {
    await processPushEvent(job, repositoryId);
    return buildPushNotificationIntent(job, repositoryId);
  }

  if (job.eventType === "pull_request") {
    await processPullRequestEvent(job, repositoryId);
    return buildPullRequestNotificationIntent(job, repositoryId);
  }

  if (
    job.eventType === "issues" ||
    job.eventType === "issue_comment" ||
    job.eventType === "pull_request_review" ||
    job.eventType === "pull_request_review_comment"
  ) {
    await processIssueLikeEvent(job, repositoryId);
    return null;
  }

  throw new Error(`Unsupported GitHub event type: ${job.eventType}`);
}
