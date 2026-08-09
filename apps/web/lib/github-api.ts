import { apiFetch, throwIfNotOk } from "./api-client";

export type RepositoryState = "connected" | "indexing" | "indexed" | "live_webhook" | "disabled" | "error";

export interface Repository {
  id: string;
  projectId: string;
  githubRepoId: string;
  fullName: string;
  installationId: string;
  state: RepositoryState;
  headSha?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GithubRepoCandidate {
  githubRepoId: string;
  fullName: string;
  installationId: string;
}

export interface IngestionEventSummary {
  id: string;
  eventType: string;
  action?: string;
  deliveryId: string;
  repositoryFullName?: string;
  entityId?: string;
  receivedAt: string;
}

export interface AddRepositoryInput {
  githubRepoId: string;
  fullName: string;
  installationId: string;
}

export const githubKeys = {
  installUrl: (projectId: string) => ["projects", projectId, "github", "install-url"] as const,
  candidates: (projectId: string) => ["projects", projectId, "github", "candidates"] as const,
  events: (projectId: string) => ["projects", projectId, "github", "events"] as const,
  repository: (projectId: string) => ["projects", projectId, "repository"] as const,
};

export async function getInstallUrl(projectId: string): Promise<string> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/github/install-url`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: { url: string } };
  return body.data.url;
}

export async function getCandidates(projectId: string): Promise<GithubRepoCandidate[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/github/candidates`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: GithubRepoCandidate[] };
  return body.data;
}

export async function getEvents(projectId: string, limit = 20): Promise<IngestionEventSummary[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/github/events?limit=${limit}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: IngestionEventSummary[] };
  return body.data;
}

export async function getRepository(projectId: string): Promise<Repository | null> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/repository`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Repository | null };
  return body.data;
}

export async function addRepository(projectId: string, input: AddRepositoryInput): Promise<Repository> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/repository`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Repository };
  return body.data;
}

export async function removeRepository(projectId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/repository`, { method: "DELETE" });
  await throwIfNotOk(res);
}
