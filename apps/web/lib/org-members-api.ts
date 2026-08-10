import { apiFetch, throwIfNotOk } from "./api-client";

export type OrgRole = "admin" | "lead" | "developer";

export interface OrgMember {
  orgId: string;
  userId: string;
  role: OrgRole;
  joinedAt?: string;
}

export interface UpdateOrgMemberInput {
  role: OrgRole;
}

export const orgMemberKeys = {
  list: (orgId: string) => ["orgs", orgId, "members"] as const,
};

export async function listOrgMembers(orgId: string): Promise<OrgMember[]> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/members`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: OrgMember[] };
  return body.data;
}

// No addOrgMember here anymore — membership is only granted by accepting an
// invitation (see invitations-api.ts's createOrgInvitation + acceptInvitation).

export async function updateOrgMemberRole(
  orgId: string,
  userId: string,
  input: UpdateOrgMemberInput,
): Promise<OrgMember> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/members/${userId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: OrgMember };
  return body.data;
}

export async function removeOrgMember(orgId: string, userId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/members/${userId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}
