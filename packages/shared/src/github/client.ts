import { getInstallationToken } from "./app-auth.js";

export interface ChangedFile {
  path: string;
  status: "added" | "removed" | "modified" | "renamed" | "copied" | "changed" | "unchanged";
  additions: number;
  deletions: number;
  changes: number;
  /** GitHub's blob sha for this file's new content — distinct from the commit sha. */
  blobSha: string;
  previousPath?: string;
}

interface GithubFileApiItem {
  filename: string;
  status: ChangedFile["status"];
  additions: number;
  deletions: number;
  changes: number;
  sha: string;
  previous_filename?: string;
}

function mapFile(item: GithubFileApiItem): ChangedFile {
  return {
    path: item.filename,
    status: item.status,
    additions: item.additions,
    deletions: item.deletions,
    changes: item.changes,
    blobSha: item.sha,
    ...(item.previous_filename ? { previousPath: item.previous_filename } : {})
  };
}

function checkRateLimit(res: Response): void {
  const remaining = res.headers.get("x-ratelimit-remaining");
  if (remaining !== null && Number(remaining) < 100) {
    console.warn("[shared][github] rate limit running low", { remaining });
  }
}

async function githubGet(url: string, installationToken: string): Promise<Response> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${installationToken}`, Accept: "application/vnd.github+json" }
  });
  checkRateLimit(res);
  if (!res.ok) {
    throw new Error(`GitHub API request failed: ${res.status} ${url} — ${await res.text()}`);
  }
  return res;
}

// 300/page (compare) or 100/page (PR files) × 3 pages caps a single diff at
// 900/300 files — generous for a real PR/push, avoids unbounded pagination
// on a pathological case (e.g. a squash of a huge branch).
const MAX_PAGES = 3;

/** Changed files between two known commits — the push-event case. */
export async function getPushChangedFiles(
  installationId: number,
  owner: string,
  repo: string,
  base: string,
  head: string
): Promise<ChangedFile[]> {
  const token = await getInstallationToken(installationId);
  const files: ChangedFile[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await githubGet(
      `https://api.github.com/repos/${owner}/${repo}/compare/${base}...${head}?page=${page}&per_page=300`,
      token
    );
    const body = (await res.json()) as { files?: GithubFileApiItem[] };
    const pageFiles = body.files ?? [];
    files.push(...pageFiles.map(mapFile));
    if (pageFiles.length < 300) break;
    if (page === MAX_PAGES) {
      console.warn("[shared][github] compare result truncated at page cap", { owner, repo, base, head, page });
    }
  }
  return files;
}

/**
 * Fetches one blob's raw text content via the Git Blobs API, for transient
 * use only (e.g. import parsing) — never persisted to Postgres, matching
 * the "no raw code in the graph" storage rule (Chapter 8). Returns null on
 * a >1MB blob (GitHub's Blobs API rejects those, and this is best-effort
 * static analysis, not a hard requirement) or if the content isn't valid
 * UTF-8 text (binary files, no imports to extract anyway).
 */
export async function getFileContent(installationId: number, owner: string, repo: string, blobSha: string): Promise<string | null> {
  const token = await getInstallationToken(installationId);
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/blobs/${blobSha}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }
  });
  checkRateLimit(res);
  if (!res.ok) {
    if (res.status === 404 || res.status === 422) return null; // e.g. blob too large for this API
    throw new Error(`GitHub API request failed: ${res.status} blobs/${blobSha} — ${await res.text()}`);
  }
  const body = (await res.json()) as { content: string; encoding: string };
  if (body.encoding !== "base64") return null;
  try {
    return Buffer.from(body.content, "base64").toString("utf8");
  } catch {
    return null;
  }
}

/** Changed files for a pull request — the pull_request-event case. */
export async function getPullRequestChangedFiles(
  installationId: number,
  owner: string,
  repo: string,
  pullNumber: number
): Promise<ChangedFile[]> {
  const token = await getInstallationToken(installationId);
  const files: ChangedFile[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await githubGet(
      `https://api.github.com/repos/${owner}/${repo}/pulls/${pullNumber}/files?page=${page}&per_page=100`,
      token
    );
    const pageFiles = (await res.json()) as GithubFileApiItem[];
    files.push(...pageFiles.map(mapFile));
    if (pageFiles.length < 100) break;
    if (page === MAX_PAGES) {
      console.warn("[shared][github] PR files result truncated at page cap", { owner, repo, pullNumber, page });
    }
  }
  return files;
}
