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
  search?: string;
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
  permissions: (projectId: string) => ["projects", projectId, "permissions"] as const,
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

// Self-service — removes the caller's own membership, distinct from
// removeProjectMember (project-members-api.ts) which is an admin acting on
// someone else. See use-project-permissions.ts for gating "can I even see
// this action" separately from "am I actually a member, so leaving makes
// sense at all."
export async function leaveProject(projectId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/leave`, { method: "POST" });
  await throwIfNotOk(res);
}

// The caller's own effective permission keys for this project (org-role
// floor + any project/team role_id, same union RoleService.
// getEffectivePermissions and PermissionsGuard use server-side) — lets the
// UI hide or disable actions it already knows would 403, instead of only
// finding out after a failed request. See use-project-permissions.ts.
export async function getMyProjectPermissions(projectId: string): Promise<string[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/permissions`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: string[] };
  return body.data;
}
