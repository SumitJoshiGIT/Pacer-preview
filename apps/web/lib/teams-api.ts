import { apiFetch, throwIfNotOk } from "./api-client";

export interface Team {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

// No role field, unlike OrgMember/ProjectMember — a team's project-facing
// role comes from ProjectTeam (project-teams-api.ts), uniform across every
// member, not per-member here.
export interface TeamMember {
  teamId: string;
  userId: string;
  addedAt?: string;
}

export interface CreateTeamInput {
  name: string;
  description?: string;
}

export interface UpdateTeamInput {
  name?: string;
  description?: string;
}

export interface AddTeamMemberInput {
  userId: string;
}

export const teamKeys = {
  list: (orgId: string) => ["orgs", orgId, "teams"] as const,
  detail: (teamId: string) => ["teams", "detail", teamId] as const,
  members: (teamId: string) => ["teams", teamId, "members"] as const,
};

export async function listTeams(orgId: string): Promise<Team[]> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/teams`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Team[] };
  return body.data;
}

export async function createTeam(orgId: string, input: CreateTeamInput): Promise<Team> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/teams`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Team };
  return body.data;
}

export async function getTeam(teamId: string): Promise<Team> {
  const res = await apiFetch(`/api/v1/teams/${teamId}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Team };
  return body.data;
}

export async function updateTeam(teamId: string, input: UpdateTeamInput): Promise<Team> {
  const res = await apiFetch(`/api/v1/teams/${teamId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Team };
  return body.data;
}

export async function deleteTeam(teamId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/teams/${teamId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const res = await apiFetch(`/api/v1/teams/${teamId}/members`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: TeamMember[] };
  return body.data;
}

// Direct/instant — userId must already be an org member (checked
// server-side); no invitation involved, see team.service.ts's comment.
export async function addTeamMember(teamId: string, input: AddTeamMemberInput): Promise<TeamMember> {
  const res = await apiFetch(`/api/v1/teams/${teamId}/members`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: TeamMember };
  return body.data;
}

export async function removeTeamMember(teamId: string, userId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/teams/${teamId}/members/${userId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}
