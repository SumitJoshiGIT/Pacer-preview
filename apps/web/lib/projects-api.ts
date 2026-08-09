import { apiFetch, throwIfNotOk } from "./api-client";

export type ProjectStatus = "draft" | "active" | "archived";

export interface Project {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  ownerId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface ListProjectsParams {
  page?: number;
  limit?: number;
  orgId?: string;
}

export interface CreateProjectInput {
  orgId: string;
  name: string;
  description?: string;
  status?: ProjectStatus;
}

// orgId is deliberately absent — the API's UpdateProjectDto doesn't accept it,
// a project's org is fixed at creation.
export interface UpdateProjectInput {
  name?: string;
  description?: string;
  status?: ProjectStatus;
}

export const projectKeys = {
  all: ["projects"] as const,
  list: (params?: ListProjectsParams) => ["projects", "list", params ?? {}] as const,
  detail: (projectId: string) => ["projects", "detail", projectId] as const,
};

function buildQuery(params: ListProjectsParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function listProjects(params: ListProjectsParams = {}): Promise<PaginatedResult<Project>> {
  const res = await apiFetch(`/api/v1/projects${buildQuery(params)}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: PaginatedResult<Project> };
  return body.data;
}

export async function getProject(projectId: string): Promise<Project> {
  const res = await apiFetch(`/api/v1/projects/${projectId}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Project };
  return body.data;
}

export async function createProject(input: CreateProjectInput): Promise<Project> {
  const res = await apiFetch("/api/v1/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Project };
  return body.data;
}

export async function updateProject(projectId: string, input: UpdateProjectInput): Promise<Project> {
  const res = await apiFetch(`/api/v1/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Project };
  return body.data;
}

export async function deleteProject(projectId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}
