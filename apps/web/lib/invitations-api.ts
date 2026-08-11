import { apiFetch, throwIfNotOk } from "./api-client";
import type { OrgRole } from "./org-members-api";

export type InvitationScope = "org" | "project";
export type InvitationStatus = "pending" | "accepted" | "declined" | "revoked" | "expired";

export interface Invitation {
  id: string;
  scope: InvitationScope;
  orgId: string;
  projectId?: string;
  invitedUserId: string;
  invitedByUserId: string;
  role: string;
  status: InvitationStatus;
  createdAt?: string;
  expiresAt?: string;
  respondedAt?: string;
}

export interface CreateOrgInvitationInput {
  userId: string;
  role: OrgRole;
}

export interface CreateProjectInvitationInput {
  userId: string;
  role: string;
}

export const invitationKeys = {
  mine: ["invitations", "mine"] as const,
  byOrg: (orgId: string) => ["invitations", "org", orgId] as const,
  byProject: (projectId: string) => ["invitations", "project", projectId] as const,
};

export async function createOrgInvitation(orgId: string, input: CreateOrgInvitationInput): Promise<Invitation> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/invitations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation };
  return body.data;
}

// Every invitation ever sent for this org (any status) — the org Members
// tab merges this with listOrgMembers so a person shows as one of
// accepted / invited / expired, not just "already in or not shown at all".
export async function listOrgInvitations(orgId: string): Promise<Invitation[]> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/invitations`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation[] };
  return body.data;
}

export async function createProjectInvitation(
  projectId: string,
  input: CreateProjectInvitationInput,
): Promise<Invitation> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/invitations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation };
  return body.data;
}

// Every invitation ever sent for this project (any status) — the project's
// Members panel (ProjectTeamDialog) merges this with listProjectMembers the
// same way listOrgInvitations feeds the org Members tab.
export async function listProjectInvitations(projectId: string): Promise<Invitation[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/invitations`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation[] };
  return body.data;
}

// Inviter-side cancel of a still-pending invitation — distinct from
// acceptInvitation/declineInvitation below, which are the invitee's own
// actions on their own invitations.
export async function revokeOrgInvitation(orgId: string, id: string): Promise<Invitation> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/invitations/${id}`, { method: "DELETE" });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation };
  return body.data;
}

export async function revokeProjectInvitation(projectId: string, id: string): Promise<Invitation> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/invitations/${id}`, { method: "DELETE" });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation };
  return body.data;
}

export async function listMyInvitations(): Promise<Invitation[]> {
  const res = await apiFetch("/api/v1/invitations");
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation[] };
  return body.data;
}

export async function acceptInvitation(id: string): Promise<Invitation> {
  const res = await apiFetch(`/api/v1/invitations/${id}/accept`, { method: "POST" });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation };
  return body.data;
}

export async function declineInvitation(id: string): Promise<Invitation> {
  const res = await apiFetch(`/api/v1/invitations/${id}/decline`, { method: "POST" });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Invitation };
  return body.data;
}
