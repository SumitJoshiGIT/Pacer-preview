import { apiFetch, throwIfNotOk } from "./api-client";

// Grants every current and future member of teamId this role on the
// project — a live grant, not a snapshot copy. Listed separately from
// ProjectMember (project-members-api.ts), never flattened together, so
// it's always clear whether access came from a team grant or a direct
// individual invite.
export interface ProjectTeam {
  projectId: string;
  teamId: string;
  role: string;
  addedAt?: string;
}

export interface GrantProjectTeamInput {
  teamId: string;
  role: string;
}

export interface UpdateProjectTeamInput {
  role: string;
}

export const projectTeamKeys = {
  list: (projectId: string) => ["projects", projectId, "teams"] as const,
};

export async function listProjectTeams(projectId: string): Promise<ProjectTeam[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/teams`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectTeam[] };
  return body.data;
}

// Direct/instant — the org already controls the team being granted access,
// so there's no individual to get consent from (unlike inviting a person).
export async function grantProjectTeam(projectId: string, input: GrantProjectTeamInput): Promise<ProjectTeam> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/teams`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectTeam };
  return body.data;
}

export async function updateProjectTeamGrant(
  projectId: string,
  teamId: string,
  input: UpdateProjectTeamInput,
): Promise<ProjectTeam> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/teams/${teamId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectTeam };
  return body.data;
}

export async function revokeProjectTeam(projectId: string, teamId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/teams/${teamId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}
