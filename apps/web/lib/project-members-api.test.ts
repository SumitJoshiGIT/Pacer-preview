import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { addProjectMember, listProjectMembers, removeProjectMember, updateProjectMemberRole } from "./project-members-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("project-members-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("listProjectMembers fetches members for the given project", async () => {
    const members = [{ projectId: "p-1", userId: "u-1", role: "Maintainer" }];
    apiFetch.mockResolvedValue(jsonResponse({ data: members }));
    await expect(listProjectMembers("p-1")).resolves.toEqual(members);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/members");
  });

  it("addProjectMember POSTs userId and a free-text role", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { projectId: "p-1", userId: "u-1", role: "Reviewer" } }));
    await addProjectMember("p-1", { userId: "u-1", role: "Reviewer" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-1", role: "Reviewer" }),
    });
  });

  it("updateProjectMemberRole PATCHes the specific member", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { projectId: "p-1", userId: "u-1", role: "Contributor" } }));
    await updateProjectMemberRole("p-1", "u-1", { role: "Contributor" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/members/u-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Contributor" }),
    });
  });

  it("removeProjectMember DELETEs the specific member", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await removeProjectMember("p-1", "u-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/members/u-1", { method: "DELETE" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "not a project member" }, 404));
    await expect(removeProjectMember("p-1", "ghost")).rejects.toBeInstanceOf(ApiError);
  });
});
