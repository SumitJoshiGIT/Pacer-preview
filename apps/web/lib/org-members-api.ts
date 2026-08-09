import { apiFetch, throwIfNotOk } from "./api-client";

export type OrgRole = "admin" | "lead" | "developer";

export interface OrgMember {
  orgId: string;
  userId: string;
  role: OrgRole;
  joinedAt?: string;
}

export interface AddOrgMemberInput {
  userId: string;
  role: OrgRole;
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

export async function addOrgMember(orgId: string, input: AddOrgMemberInput): Promise<OrgMember> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/members`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: OrgMember };
  return body.data;
}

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
