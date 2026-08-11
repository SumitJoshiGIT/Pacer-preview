import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import {
  createRole,
  deleteRole,
  listPermissionCatalog,
  listRolePermissions,
  listRoles,
  setRolePermissions,
  updateRole,
} from "./roles-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const role = { id: "role-1", orgId: "org-1", scope: "org" as const, name: "Support", isSystem: false };

describe("roles-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("listRoles fetches /orgs/:orgId/roles with no query when scope is omitted", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [role] }));
    await expect(listRoles("org-1")).resolves.toEqual([role]);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles");
  });

  it("listRoles appends ?scope= when provided", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [role] }));
    await listRoles("org-1", "project");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles?scope=project");
  });

  it("createRole POSTs scope and name", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: role }));
    await createRole("org-1", { scope: "org", name: "Support" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "org", name: "Support" }),
    });
  });

  it("updateRole PATCHes /orgs/:orgId/roles/:roleId", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { ...role, name: "Support Lead" } }));
    await updateRole("org-1", "role-1", { name: "Support Lead" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles/role-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Support Lead" }),
    });
  });

  it("deleteRole DELETEs /orgs/:orgId/roles/:roleId", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteRole("org-1", "role-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles/role-1", { method: "DELETE" });
  });

  it("listRolePermissions fetches the role's permission keys", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: ["org:members:read"] }));
    await expect(listRolePermissions("org-1", "role-1")).resolves.toEqual(["org:members:read"]);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles/role-1/permissions");
  });

  it("setRolePermissions PUTs the full replacement set", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: ["org:members:read", "org:members:manage"] }));
    await setRolePermissions("org-1", "role-1", ["org:members:read", "org:members:manage"]);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/roles/role-1/permissions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissionKeys: ["org:members:read", "org:members:manage"] }),
    });
  });

  it("listPermissionCatalog fetches the global, non-org-scoped catalog", async () => {
    const catalog = [{ key: "org:read", scope: "org" as const, description: "View organization details" }];
    apiFetch.mockResolvedValue(jsonResponse({ data: catalog }));
    await expect(listPermissionCatalog()).resolves.toEqual(catalog);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/permissions");
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "not found" }, 404));
    await expect(deleteRole("org-1", "missing")).rejects.toBeInstanceOf(ApiError);
  });
});
