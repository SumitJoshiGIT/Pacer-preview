import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IngestionJob } from "@aetherintel/shared";

const resolveRepositoryId = vi.fn();
const upsertCommitTree = vi.fn();
const upsertTreeNodes = vi.fn();
const upsertDependencyEdges = vi.fn();
const findTreeNodeId = vi.fn();
const findSymbolNodeId = vi.fn();
const insertDiscussion = vi.fn();
const embeddingsUpsert = vi.fn();
const computeEmbeddingId = vi.fn().mockReturnValue("computed-embedding-id");
const getPushChangedFiles = vi.fn();
const getPullRequestChangedFiles = vi.fn();
const getFileContent = vi.fn();

vi.mock("../pipeline/pool.js", () => ({ pool: {} }));
vi.mock("../pipeline/repository-resolver.js", () => ({
  RepositoryResolver: vi.fn().mockImplementation(function RepositoryResolver() {
    return { resolveRepositoryId };
  })
}));
vi.mock("../pipeline/graph-store.js", () => ({
  GraphStore: vi.fn().mockImplementation(function GraphStore() {
    return { upsertCommitTree, upsertTreeNodes, upsertDependencyEdges, findTreeNodeId, findSymbolNodeId, insertDiscussion };
  })
}));
vi.mock("../pipeline/embeddings.js", () => ({
  EmbeddingPipeline: vi.fn().mockImplementation(function EmbeddingPipeline() {
    return { upsert: embeddingsUpsert };
  }),
  computeEmbeddingId
}));
vi.mock("@aetherintel/shared", () => ({
  getPushChangedFiles,
  getPullRequestChangedFiles,
  getFileContent
}));

const { processGithubEvent } = await import("../processors/github.js");

function makeJob(overrides: Partial<IngestionJob> = {}): IngestionJob {
  return {
    source: "github",
    eventType: "push",
    action: null,
    tenantId: "tenant-1",
    deliveryId: "delivery-1",
    idempotencyKey: "delivery-1",
    repositoryId: 42,
    repositoryFullName: "acme/widgets",
    installationId: null,
    entityId: null,
    payload: {},
    receivedAt: new Date().toISOString(),
    ...overrides
  };
}

describe("processGithubEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    resolveRepositoryId.mockResolvedValue("repo-uuid-1");
    upsertCommitTree.mockResolvedValue({ commitTreeId: "tree-1" });
    upsertTreeNodes.mockResolvedValue(undefined);
    upsertDependencyEdges.mockResolvedValue(undefined);
    findTreeNodeId.mockResolvedValue(null);
    findSymbolNodeId.mockResolvedValue(null);
    insertDiscussion.mockResolvedValue(undefined);
    embeddingsUpsert.mockResolvedValue(undefined);
    getFileContent.mockResolvedValue(null);
    getPushChangedFiles.mockResolvedValue([]);
    getPullRequestChangedFiles.mockResolvedValue([]);
  });

  it("returns null for installation events without resolving a repository", async () => {
    const result = await processGithubEvent(makeJob({ eventType: "installation" }));
    expect(result).toBeNull();
    expect(resolveRepositoryId).not.toHaveBeenCalled();
  });

  it("returns null for installation_repositories events too", async () => {
    const result = await processGithubEvent(makeJob({ eventType: "installation_repositories" }));
    expect(result).toBeNull();
    expect(resolveRepositoryId).not.toHaveBeenCalled();
  });

  it("returns null for create (ref lifecycle) events without resolving a repository", async () => {
    const result = await processGithubEvent(makeJob({ eventType: "create" }));
    expect(result).toBeNull();
    expect(resolveRepositoryId).not.toHaveBeenCalled();
  });

  it("returns null for delete (ref lifecycle) events without resolving a repository", async () => {
    const result = await processGithubEvent(makeJob({ eventType: "delete" }));
    expect(result).toBeNull();
    expect(resolveRepositoryId).not.toHaveBeenCalled();
  });

  it("returns null when the repository is not connected yet", async () => {
    resolveRepositoryId.mockResolvedValue(null);
    const result = await processGithubEvent(makeJob({ eventType: "push" }));
    expect(result).toBeNull();
    expect(upsertCommitTree).not.toHaveBeenCalled();
  });

  it("returns a 'New commits pushed' intent for a branch-creation push, skipping the file diff", async () => {
    const result = await processGithubEvent(
      makeJob({
        eventType: "push",
        payload: {
          ref: "refs/heads/main",
          before: "0000000000000000000000000000000000000000",
          after: "abc123",
          commits: [{}, {}]
        }
      })
    );

    expect(upsertCommitTree).toHaveBeenCalledWith(
      expect.objectContaining({ repositoryId: "repo-uuid-1", commitSha: "abc123", parentSha: null })
    );
    expect(getPushChangedFiles).not.toHaveBeenCalled();
    expect(upsertTreeNodes).not.toHaveBeenCalled();
    expect(result).toEqual({
      repositoryId: "repo-uuid-1",
      title: "New commits pushed",
      message: "2 commits pushed to acme/widgets on main."
    });
  });

  it("skips entirely for a branch-deletion push (after is the zero sha)", async () => {
    const result = await processGithubEvent(
      makeJob({
        eventType: "push",
        payload: {
          ref: "refs/heads/feature/gone",
          before: "some-real-sha",
          after: "0000000000000000000000000000000000000000"
        }
      })
    );

    expect(upsertCommitTree).not.toHaveBeenCalled();
    expect(getPushChangedFiles).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it("extracts the real commit author from head_commit.author for a push event", async () => {
    await processGithubEvent(
      makeJob({
        eventType: "push",
        payload: {
          ref: "refs/heads/main",
          before: "before-sha",
          after: "after-sha",
          head_commit: { timestamp: "2026-01-01T00:00:00Z", author: { name: "Ada Lovelace", email: "ada@example.com" } }
        }
      })
    );

    expect(upsertCommitTree).toHaveBeenCalledWith(
      expect.objectContaining({
        authoredAt: "2026-01-01T00:00:00Z",
        authorName: "Ada Lovelace",
        authorEmail: "ada@example.com"
      })
    );
  });

  it("fetches real changed files and populates tree_nodes for a normal push", async () => {
    getPushChangedFiles.mockResolvedValue([
      { path: "src/a.ts", status: "modified", additions: 3, deletions: 1, changes: 4, blobSha: "blob-a" },
      { path: "src/b.ts", status: "added", additions: 10, deletions: 0, changes: 10, blobSha: "blob-b" }
    ]);

    const result = await processGithubEvent(
      makeJob({
        eventType: "push",
        installationId: 555,
        payload: { ref: "refs/heads/main", before: "before-sha", after: "after-sha", commits: [{}] }
      })
    );

    expect(getPushChangedFiles).toHaveBeenCalledWith(555, "acme", "widgets", "before-sha", "after-sha");
    expect(upsertTreeNodes).toHaveBeenCalledWith([
      expect.objectContaining({
        commitTreeId: "tree-1",
        nodeType: "file",
        path: "src/a.ts",
        nodeHash: "blob-a",
        metrics: { status: "modified", additions: 3, deletions: 1, changes: 4 }
      }),
      expect.objectContaining({ path: "src/b.ts", nodeHash: "blob-b" })
    ]);
    expect(result?.title).toBe("New commits pushed");
  });

  describe("dependency-edge extraction (imports)", () => {
    function pushJob() {
      return makeJob({
        eventType: "push",
        installationId: 555,
        payload: { ref: "refs/heads/main", before: "before-sha", after: "after-sha", commits: [{}] }
      });
    }

    it("writes an imports edge when a changed file's relative import resolves to another tree_node", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 3, deletions: 1, changes: 4, blobSha: "blob-a" }
      ]);
      getFileContent.mockResolvedValue(`import { b } from './b';`);
      findTreeNodeId.mockImplementation(async (_repo: string, _sha: string, path: string) =>
        path === "src/a.ts" ? "node-a" : path === "src/b.ts" ? "node-b" : null
      );

      await processGithubEvent(pushJob());

      expect(getFileContent).toHaveBeenCalledWith(555, "acme", "widgets", "blob-a");
      expect(upsertDependencyEdges).toHaveBeenCalledWith([{ fromNodeId: "node-a", toNodeId: "node-b", edgeType: "imports" }]);
    });

    it("skips a file with no relative imports without fetching a target", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-a" }
      ]);
      getFileContent.mockResolvedValue(`export const x = 1;`);

      await processGithubEvent(pushJob());

      expect(upsertDependencyEdges).toHaveBeenCalledWith([]);
    });

    it("skips edges for a removed file — nothing left to fetch content for", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/gone.ts", status: "removed", additions: 0, deletions: 5, changes: 5, blobSha: "blob-gone" }
      ]);

      await processGithubEvent(pushJob());

      expect(getFileContent).not.toHaveBeenCalled();
      expect(upsertDependencyEdges).toHaveBeenCalledWith([]);
    });

    it("fetches each changed file's content only once, reused for both import-edge and symbol extraction", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-a" }
      ]);
      getFileContent.mockResolvedValue(`export function consumer() {\n  return 1;\n}`);

      await processGithubEvent(pushJob());

      expect(getFileContent).toHaveBeenCalledTimes(1);
    });

    it("skips a non-source file (e.g. markdown) without fetching content", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "docs/readme.md", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-md" }
      ]);

      await processGithubEvent(pushJob());

      expect(getFileContent).not.toHaveBeenCalled();
    });

    it("drops an import that resolves to no known tree_node instead of throwing", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-a" }
      ]);
      getFileContent.mockResolvedValue(`import { missing } from './missing';`);
      findTreeNodeId.mockImplementation(async (_repo: string, _sha: string, path: string) => (path === "src/a.ts" ? "node-a" : null));

      const result = await processGithubEvent(pushJob());

      expect(upsertDependencyEdges).toHaveBeenCalledWith([]);
      expect(result?.title).toBe("New commits pushed");
    });

    it("logs and continues when a blob fetch throws for one file, without failing the whole push", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-a" },
        { path: "src/b.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-b" }
      ]);
      getFileContent.mockImplementation(async (_id: number, _o: string, _r: string, blobSha: string) => {
        if (blobSha === "blob-a") throw new Error("network blip");
        return `export const x = 1;`;
      });

      await expect(processGithubEvent(pushJob())).resolves.not.toThrow();
      expect(upsertDependencyEdges).toHaveBeenCalledWith([]);
    });
  });

  describe("symbol extraction and uses-edges", () => {
    function pushJob() {
      return makeJob({
        eventType: "push",
        installationId: 555,
        payload: { ref: "refs/heads/main", before: "before-sha", after: "after-sha", commits: [{}] }
      });
    }

    it("writes a top-level function as a symbol tree_node in the same upsertTreeNodes call as file nodes", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 3, deletions: 1, changes: 4, blobSha: "blob-a" }
      ]);
      getFileContent.mockResolvedValue(`export function consumer() {\n  return 1;\n}`);

      await processGithubEvent(pushJob());

      expect(upsertTreeNodes).toHaveBeenCalledTimes(1);
      expect(upsertTreeNodes).toHaveBeenCalledWith([
        expect.objectContaining({ nodeType: "file", path: "src/a.ts" }),
        expect.objectContaining({
          commitTreeId: "tree-1",
          nodeType: "symbol",
          path: "src/a.ts",
          symbolName: "consumer",
          metrics: { kind: "function", startLine: 1, endLine: 3 }
        })
      ]);
    });

    it("writes a labeled 'uses' edge when a symbol references an imported binding resolving to another symbol", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/consumer.ts", status: "modified", additions: 3, deletions: 1, changes: 4, blobSha: "blob-consumer" },
        { path: "src/helper.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-helper" }
      ]);
      getFileContent.mockImplementation(async (_id: number, _o: string, _r: string, blobSha: string) => {
        if (blobSha === "blob-consumer") return `import { helper } from './helper';\nexport function consumer() {\n  return helper();\n}`;
        return `export function helper() {\n  return 1;\n}`;
      });
      findSymbolNodeId.mockImplementation(async (_repo: string, _sha: string, path: string, symbolName: string) =>
        path === "src/consumer.ts" && symbolName === "consumer"
          ? "symbol-consumer"
          : path === "src/helper.ts" && symbolName === "helper"
            ? "symbol-helper"
            : null
      );

      await processGithubEvent(pushJob());

      expect(upsertDependencyEdges).toHaveBeenCalledWith(
        expect.arrayContaining([{ fromNodeId: "symbol-consumer", toNodeId: "symbol-helper", edgeType: "uses", label: "helper" }])
      );
    });

    it("skips a 'uses' edge for a renamed import binding that doesn't match the target's real export name", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/consumer.ts", status: "modified", additions: 3, deletions: 1, changes: 4, blobSha: "blob-consumer" }
      ]);
      getFileContent.mockResolvedValue(
        `import { helper as h } from './helper';\nexport function consumer() {\n  return h();\n}`
      );
      findSymbolNodeId.mockImplementation(async (_repo: string, _sha: string, path: string, symbolName: string) =>
        path === "src/consumer.ts" && symbolName === "consumer" ? "symbol-consumer" : null
      );

      await processGithubEvent(pushJob());

      expect(upsertDependencyEdges).toHaveBeenCalledWith([]);
    });

    it("does not extract symbols from a file with no top-level function/class declarations", async () => {
      getPushChangedFiles.mockResolvedValue([
        { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, changes: 1, blobSha: "blob-a" }
      ]);
      getFileContent.mockResolvedValue(`export const x = 1;`);

      await processGithubEvent(pushJob());

      expect(upsertTreeNodes).toHaveBeenCalledWith([expect.objectContaining({ nodeType: "file", path: "src/a.ts" })]);
    });
  });

  it("preserves previousPath in metrics for a renamed file, so the code graph can fold it correctly", async () => {
    getPushChangedFiles.mockResolvedValue([
      { path: "src/new.ts", status: "renamed", additions: 0, deletions: 0, changes: 0, blobSha: "blob-a", previousPath: "src/old.ts" }
    ]);

    await processGithubEvent(
      makeJob({
        eventType: "push",
        installationId: 555,
        payload: { ref: "refs/heads/main", before: "before-sha", after: "after-sha", commits: [{}] }
      })
    );

    expect(upsertTreeNodes).toHaveBeenCalledWith([
      expect.objectContaining({
        path: "src/new.ts",
        metrics: { status: "renamed", additions: 0, deletions: 0, changes: 0, previousPath: "src/old.ts" }
      })
    ]);
  });

  it("skips the file diff cleanly when a push event has no installationId", async () => {
    await processGithubEvent(
      makeJob({
        eventType: "push",
        installationId: null,
        payload: { ref: "refs/heads/main", before: "before-sha", after: "after-sha" }
      })
    );

    expect(getPushChangedFiles).not.toHaveBeenCalled();
    expect(upsertTreeNodes).not.toHaveBeenCalled();
  });

  it("returns a 'New pull request opened' intent and populates tree_nodes when a head sha is present", async () => {
    getPushChangedFiles.mockResolvedValue([]);
    getPullRequestChangedFiles.mockResolvedValue([
      { path: "src/feature.ts", status: "added", additions: 20, deletions: 0, changes: 20, blobSha: "blob-feature" }
    ]);

    const result = await processGithubEvent(
      makeJob({
        eventType: "pull_request",
        action: "opened",
        entityId: "7",
        installationId: 555,
        payload: {
          pull_request: {
            number: 7,
            title: "Add feature",
            body: "desc",
            head: { sha: "head-sha" },
            base: { sha: "base-sha" }
          }
        }
      })
    );

    expect(upsertCommitTree).toHaveBeenCalledWith(
      expect.objectContaining({ repositoryId: "repo-uuid-1", commitSha: "head-sha", parentSha: "base-sha" })
    );
    expect(getPullRequestChangedFiles).toHaveBeenCalledWith(555, "acme", "widgets", 7);
    expect(upsertTreeNodes).toHaveBeenCalledWith([
      expect.objectContaining({ path: "src/feature.ts", nodeHash: "blob-feature" })
    ]);
    expect(result).toEqual({
      repositoryId: "repo-uuid-1",
      title: "New pull request opened",
      message: '#7 "Add feature" opened in acme/widgets.'
    });
  });

  it("does not recompute the graph for 'opened' when no head sha is present", async () => {
    await processGithubEvent(
      makeJob({
        eventType: "pull_request",
        action: "opened",
        entityId: "7",
        payload: { pull_request: { number: 7, title: "Add feature", body: "desc", head: {}, base: {} } }
      })
    );

    expect(upsertCommitTree).not.toHaveBeenCalled();
    expect(getPullRequestChangedFiles).not.toHaveBeenCalled();
  });

  it("returns a 'Pull request updated' intent and recomputes the graph when action is 'synchronize'", async () => {
    getPullRequestChangedFiles.mockResolvedValue([]);

    const result = await processGithubEvent(
      makeJob({
        eventType: "pull_request",
        action: "synchronize",
        entityId: "7",
        installationId: 555,
        payload: {
          pull_request: { number: 7, title: "Add feature", body: "desc", head: { sha: "head-sha" }, base: { sha: "base-sha" } }
        }
      })
    );

    expect(upsertCommitTree).toHaveBeenCalledWith(
      expect.objectContaining({ repositoryId: "repo-uuid-1", commitSha: "head-sha", parentSha: "base-sha" })
    );
    expect(getPullRequestChangedFiles).toHaveBeenCalledWith(555, "acme", "widgets", 7);
    expect(result).toEqual({
      repositoryId: "repo-uuid-1",
      title: "Pull request updated",
      message: 'New commits pushed to #7 "Add feature" in acme/widgets.'
    });
  });

  it("uses pull_request.user.login as a best-effort author (no email) on synchronize", async () => {
    getPullRequestChangedFiles.mockResolvedValue([]);

    await processGithubEvent(
      makeJob({
        eventType: "pull_request",
        action: "synchronize",
        entityId: "7",
        installationId: 555,
        payload: {
          pull_request: {
            number: 7,
            title: "Add feature",
            body: "desc",
            head: { sha: "head-sha" },
            base: { sha: "base-sha" },
            updated_at: "2026-02-02T00:00:00Z",
            user: { login: "sumitjoshigit" }
          }
        }
      })
    );

    expect(upsertCommitTree).toHaveBeenCalledWith(
      expect.objectContaining({
        authoredAt: "2026-02-02T00:00:00Z",
        authorName: "sumitjoshigit",
        authorEmail: null
      })
    );
  });

  it("returns null for any other pull_request action (e.g. 'edited') and does not touch the graph", async () => {
    const result = await processGithubEvent(
      makeJob({
        eventType: "pull_request",
        action: "edited",
        entityId: "7",
        payload: { pull_request: { number: 7, title: "Add feature", body: "desc", head: { sha: "head-sha" }, base: {} } }
      })
    );

    expect(result).toBeNull();
    expect(upsertCommitTree).not.toHaveBeenCalled();
  });

  describe("review comment discussion anchoring (FR-5.1)", () => {
    function reviewCommentJob(overrides: Partial<IngestionJob> = {}) {
      return makeJob({
        eventType: "pull_request_review_comment",
        payload: {
          comment: { id: 999, path: "src/a.ts", line: 12, start_line: 10, user: { login: "octocat" } },
          pull_request: { head: { sha: "head-sha" } }
        },
        ...overrides
      });
    }

    it("anchors the comment to its tree_node, regardless of VOYAGE_API_KEY", async () => {
      findTreeNodeId.mockResolvedValue("node-1");

      await processGithubEvent(reviewCommentJob());

      expect(findTreeNodeId).toHaveBeenCalledWith("repo-uuid-1", "head-sha", "src/a.ts");
      expect(insertDiscussion).toHaveBeenCalledWith({
        treeNodeId: "node-1",
        source: "review_comment",
        externalId: "999",
        hunkStartLine: 10,
        hunkEndLine: 12,
        authorName: "octocat",
        authorEmail: null,
        embeddingId: "computed-embedding-id"
      });
    });

    it("skips cleanly when no tree_node matches the comment's path/commit", async () => {
      findTreeNodeId.mockResolvedValue(null);

      await processGithubEvent(reviewCommentJob());

      expect(insertDiscussion).not.toHaveBeenCalled();
    });

    it("skips cleanly when the comment payload is missing path/head sha/id", async () => {
      await processGithubEvent(makeJob({ eventType: "pull_request_review_comment", payload: {} }));

      expect(findTreeNodeId).not.toHaveBeenCalled();
      expect(insertDiscussion).not.toHaveBeenCalled();
    });

    it("does not anchor issue_comment or pull_request_review — neither carries a path/line", async () => {
      await processGithubEvent(makeJob({ eventType: "issue_comment", payload: { comment: { body: "hi" } } }));
      await processGithubEvent(makeJob({ eventType: "pull_request_review", payload: { review: { body: "lgtm" } } }));

      expect(findTreeNodeId).not.toHaveBeenCalled();
      expect(insertDiscussion).not.toHaveBeenCalled();
    });

    it("computes the embedding id exactly once and shares it between the discussion anchor and the embeddings row", async () => {
      vi.stubEnv("MOCK_EMBEDDINGS", "true");
      findTreeNodeId.mockResolvedValue("node-1");

      await processGithubEvent(reviewCommentJob({ entityId: "42" }));

      // Previously computed twice with two different, unrelated hash inputs —
      // one for the discussion anchor (real headSha/path, sourceType
      // "comment"), one for the embeddings row (commitSha "n/a", sourceType
      // "review") — so they could never join back together. Now there's one
      // computation, reused for both.
      expect(computeEmbeddingId).toHaveBeenCalledTimes(1);
      expect(computeEmbeddingId).toHaveBeenCalledWith({
        repoId: "repo-uuid-1",
        commitSha: "n/a",
        filePath: "pull_request_review_comment/42",
        nodeHash: expect.any(String),
        sourceType: "review"
      });

      const discussionEmbeddingId = insertDiscussion.mock.calls[0][0].embeddingId;
      const upsertedEmbeddingId = embeddingsUpsert.mock.calls[0][0][0].embeddingId;
      expect(discussionEmbeddingId).toBe(upsertedEmbeddingId);
    });
  });

  describe("embeddings deferral (VOYAGE_API_KEY guard)", () => {
    it("skips the PR title/body embedding when VOYAGE_API_KEY is not set", async () => {
      await processGithubEvent(
        makeJob({
          eventType: "pull_request",
          action: "edited",
          entityId: "7",
          payload: { pull_request: { number: 7, title: "Add feature", body: "desc", head: {}, base: {} } }
        })
      );
      expect(embeddingsUpsert).not.toHaveBeenCalled();
    });

    it("embeds the PR title/body when VOYAGE_API_KEY is set", async () => {
      vi.stubEnv("VOYAGE_API_KEY", "test-key");
      await processGithubEvent(
        makeJob({
          eventType: "pull_request",
          action: "edited",
          entityId: "7",
          payload: { pull_request: { number: 7, title: "Add feature", body: "desc", head: {}, base: {} } }
        })
      );
      expect(embeddingsUpsert).toHaveBeenCalled();
    });

    it.each(["issues", "issue_comment", "pull_request_review", "pull_request_review_comment"] as const)(
      "skips embedding for %s events when VOYAGE_API_KEY is not set",
      async (eventType) => {
        const result = await processGithubEvent(makeJob({ eventType, payload: { issue: { title: "t", body: "b" } } }));
        expect(result).toBeNull();
        expect(embeddingsUpsert).not.toHaveBeenCalled();
      }
    );

    it.each(["issues", "issue_comment", "pull_request_review", "pull_request_review_comment"] as const)(
      "embeds %s events when VOYAGE_API_KEY is set",
      async (eventType) => {
        vi.stubEnv("VOYAGE_API_KEY", "test-key");
        const result = await processGithubEvent(makeJob({ eventType, payload: { issue: { title: "t", body: "b" } } }));
        expect(result).toBeNull();
        expect(embeddingsUpsert).toHaveBeenCalled();
      }
    );

    it("embeds the PR title/body when MOCK_EMBEDDINGS=true, even without a VOYAGE_API_KEY", async () => {
      vi.stubEnv("MOCK_EMBEDDINGS", "true");
      await processGithubEvent(
        makeJob({
          eventType: "pull_request",
          action: "edited",
          entityId: "7",
          payload: { pull_request: { number: 7, title: "Add feature", body: "desc", head: {}, base: {} } }
        })
      );
      expect(embeddingsUpsert).toHaveBeenCalled();
    });

    it.each(["issues", "issue_comment", "pull_request_review", "pull_request_review_comment"] as const)(
      "embeds %s events when MOCK_EMBEDDINGS=true, even without a VOYAGE_API_KEY",
      async (eventType) => {
        vi.stubEnv("MOCK_EMBEDDINGS", "true");
        const result = await processGithubEvent(makeJob({ eventType, payload: { issue: { title: "t", body: "b" } } }));
        expect(result).toBeNull();
        expect(embeddingsUpsert).toHaveBeenCalled();
      }
    );
  });
});
