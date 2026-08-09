import { apiFetch, throwIfNotOk } from "./api-client";

export interface ProjectMember {
  projectId: string;
  userId: string;
  role: string;
  addedAt?: string;
}

export interface AddProjectMemberInput {
  userId: string;
  role: string;
}

export interface UpdateProjectMemberInput {
  role: string;
}

// Suggestions only — the role field accepts any free text (see the
// datalist-backed input in project-team-dialog.tsx). Not an enum: project
// roles are user-defined labels, unlike OrgMember's fixed admin/lead/developer.
export const SUGGESTED_PROJECT_ROLES = ["Maintainer", "Contributor", "Reviewer", "Viewer"];

export const projectMemberKeys = {
  list: (projectId: string) => ["projects", projectId, "members"] as const,
};

export async function listProjectMembers(projectId: string): Promise<ProjectMember[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/members`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectMember[] };
  return body.data;
}

export async function addProjectMember(projectId: string, input: AddProjectMemberInput): Promise<ProjectMember> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/members`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectMember };
  return body.data;
}

export async function updateProjectMemberRole(
  projectId: string,
  userId: string,
  input: UpdateProjectMemberInput,
): Promise<ProjectMember> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/members/${userId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectMember };
  return body.data;
}

export async function removeProjectMember(projectId: string, userId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/members/${userId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}
