import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../app-auth.js", () => ({
  getInstallationToken: vi.fn().mockResolvedValue("installation-token")
}));

function jsonResponse(body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: true,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => body
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("getPushChangedFiles", () => {
  it("maps GitHub's file shape to ChangedFile, excluding patch", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        files: [
          { filename: "src/a.ts", status: "modified", additions: 3, deletions: 1, changes: 4, sha: "blob-sha-a", patch: "@@ -1 +1 @@" }
        ]
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const { getPushChangedFiles } = await import("../client.js");
    const files = await getPushChangedFiles(1, "acme", "widgets", "base-sha", "head-sha");

    expect(files).toEqual([
      { path: "src/a.ts", status: "modified", additions: 3, deletions: 1, changes: 4, blobSha: "blob-sha-a" }
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.github.com/repos/acme/widgets/compare/base-sha...head-sha?page=1&per_page=300"
    );
  });

  it("includes previousPath for renamed files", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          files: [{ filename: "new.ts", previous_filename: "old.ts", status: "renamed", additions: 0, deletions: 0, changes: 0, sha: "s1" }]
        })
      )
    );
    const { getPushChangedFiles } = await import("../client.js");
    const files = await getPushChangedFiles(1, "acme", "widgets", "b", "h");
    expect(files[0].previousPath).toBe("old.ts");
  });

  it("paginates when a page returns a full 300 files", async () => {
    const fullPage = { files: Array.from({ length: 300 }, (_, i) => ({ filename: `f${i}.ts`, status: "modified", additions: 1, deletions: 0, changes: 1, sha: `sha${i}` })) };
    const shortPage = { files: [{ filename: "last.ts", status: "modified", additions: 1, deletions: 0, changes: 1, sha: "shaLast" }] };
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(fullPage)).mockResolvedValueOnce(jsonResponse(shortPage));
    vi.stubGlobal("fetch", fetchMock);

    const { getPushChangedFiles } = await import("../client.js");
    const files = await getPushChangedFiles(1, "acme", "widgets", "b", "h");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(files).toHaveLength(301);
  });

  it("does not paginate when a page returns fewer than 300 files", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ files: [{ filename: "a.ts", status: "added", additions: 1, deletions: 0, changes: 1, sha: "s" }] }));
    vi.stubGlobal("fetch", fetchMock);

    const { getPushChangedFiles } = await import("../client.js");
    await getPushChangedFiles(1, "acme", "widgets", "b", "h");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws on a non-OK response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404, headers: { get: () => null }, text: async () => "Not Found" })
    );
    const { getPushChangedFiles } = await import("../client.js");
    await expect(getPushChangedFiles(1, "acme", "widgets", "b", "h")).rejects.toThrow("GitHub API request failed: 404");
  });

  it("logs a warning when the rate limit is running low", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ files: [] }, { "x-ratelimit-remaining": "42" }))
    );
    const { getPushChangedFiles } = await import("../client.js");
    await getPushChangedFiles(1, "acme", "widgets", "b", "h");

    expect(warnSpy).toHaveBeenCalledWith("[shared][github] rate limit running low", { remaining: "42" });
    warnSpy.mockRestore();
  });
});

describe("getPullRequestChangedFiles", () => {
  it("hits the PR-files endpoint and maps fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([{ filename: "b.ts", status: "added", additions: 10, deletions: 0, changes: 10, sha: "sha-b" }])
    );
    vi.stubGlobal("fetch", fetchMock);

    const { getPullRequestChangedFiles } = await import("../client.js");
    const files = await getPullRequestChangedFiles(1, "acme", "widgets", 7);

    expect(fetchMock.mock.calls[0][0]).toBe("https://api.github.com/repos/acme/widgets/pulls/7/files?page=1&per_page=100");
    expect(files).toEqual([{ path: "b.ts", status: "added", additions: 10, deletions: 0, changes: 10, blobSha: "sha-b" }]);
  });
});
