import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { addOrgMember, listOrgMembers, removeOrgMember, updateOrgMemberRole } from "./org-members-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("org-members-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("listOrgMembers fetches members for the given org", async () => {
    const members = [{ orgId: "org-1", userId: "u-1", role: "admin" as const }];
    apiFetch.mockResolvedValue(jsonResponse({ data: members }));
    await expect(listOrgMembers("org-1")).resolves.toEqual(members);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/members");
  });

  it("addOrgMember POSTs userId and role", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { orgId: "org-1", userId: "u-1", role: "developer" } }));
    await addOrgMember("org-1", { userId: "u-1", role: "developer" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-1", role: "developer" }),
    });
  });

  it("updateOrgMemberRole PATCHes the specific member", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { orgId: "org-1", userId: "u-1", role: "lead" } }));
    await updateOrgMemberRole("org-1", "u-1", { role: "lead" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/members/u-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "lead" }),
    });
  });

  it("removeOrgMember DELETEs the specific member", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await removeOrgMember("org-1", "u-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/members/u-1", { method: "DELETE" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "already a member" }, 409));
    await expect(addOrgMember("org-1", { userId: "u-1", role: "admin" })).rejects.toBeInstanceOf(ApiError);
  });
});
