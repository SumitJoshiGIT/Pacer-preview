import { apiFetch, throwIfNotOk } from "./api-client";
import type { OrgRole } from "./org-members-api";

export type InvitationScope = "org" | "project";
export type InvitationStatus = "pending" | "accepted" | "declined" | "revoked";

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
