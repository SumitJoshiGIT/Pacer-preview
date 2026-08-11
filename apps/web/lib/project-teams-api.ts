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
  roleId?: string;
  addedAt?: string;
}

export interface GrantProjectTeamInput {
  teamId: string;
  role: string;
}

export interface UpdateProjectTeamInput {
  role: string;
  // Same three-state (omitted/id/null) pattern as UpdateProjectMemberInput.
  roleId?: string | null;
}

// One row per (user, team) — a project_teams grant resolved down to the
// individual people who inherit it via team_members. What ProjectTeam
// above deliberately doesn't do on its own (it's grant-level: team_id +
// role, not people) — see apps/api's ProjectService.listTeamGrantedMembers
// and docs/architecture/access-and-inheritance.md.
export interface ProjectTeamMember {
  userId: string;
  teamId: string;
  teamName: string;
  role: string;
}

export const projectTeamKeys = {
  list: (projectId: string) => ["projects", projectId, "teams"] as const,
};

export const projectTeamMemberKeys = {
  list: (projectId: string) => ["projects", projectId, "team-members"] as const,
};

export async function listProjectTeams(projectId: string): Promise<ProjectTeam[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/teams`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectTeam[] };
  return body.data;
}

export async function listProjectTeamGrantedMembers(projectId: string): Promise<ProjectTeamMember[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/team-members`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectTeamMember[] };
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
