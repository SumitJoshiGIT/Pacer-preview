import { apiFetch, throwIfNotOk } from "./api-client";

export type RoleScope = "org" | "project" | "team";

export interface Role {
  id: string;
  orgId: string;
  scope: RoleScope;
  name: string;
  description?: string;
  isSystem: boolean;
  systemKey?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Permission {
  key: string;
  scope: RoleScope;
  description: string;
}

export interface CreateRoleInput {
  scope: RoleScope;
  name: string;
  description?: string;
}

export interface UpdateRoleInput {
  name?: string;
  description?: string;
}

export const roleKeys = {
  list: (orgId: string) => ["orgs", orgId, "roles"] as const,
  permissions: (roleId: string) => ["roles", roleId, "permissions"] as const,
};

export const permissionCatalogKey = ["permissions", "catalog"] as const;

export async function listRoles(orgId: string, scope?: RoleScope): Promise<Role[]> {
  const query = scope ? `?scope=${scope}` : "";
  const res = await apiFetch(`/api/v1/orgs/${orgId}/roles${query}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Role[] };
  return body.data;
}

export async function createRole(orgId: string, input: CreateRoleInput): Promise<Role> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/roles`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Role };
  return body.data;
}

export async function updateRole(orgId: string, roleId: string, input: UpdateRoleInput): Promise<Role> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/roles/${roleId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Role };
  return body.data;
}

export async function deleteRole(orgId: string, roleId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/roles/${roleId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}

export async function listRolePermissions(orgId: string, roleId: string): Promise<string[]> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/roles/${roleId}/permissions`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: string[] };
  return body.data;
}

// Full-replace, not incremental — matches the checkbox-matrix UI (save
// sends the complete checked set) and SetRolePermissionsDto server-side.
export async function setRolePermissions(orgId: string, roleId: string, permissionKeys: string[]): Promise<string[]> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/roles/${roleId}/permissions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ permissionKeys }),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: string[] };
  return body.data;
}

// The fixed, global permission catalog — same for every org, not org-scoped.
export async function listPermissionCatalog(): Promise<Permission[]> {
  const res = await apiFetch(`/api/v1/permissions`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Permission[] };
  return body.data;
}
