import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import {
  addTeamMember,
  createTeam,
  deleteTeam,
  getTeam,
  listTeamMembers,
  listTeams,
  removeTeamMember,
  updateTeam,
} from "./teams-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const team = { id: "t-1", orgId: "org-1", name: "Backend" };

describe("teams-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("listTeams fetches /orgs/:orgId/teams", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [team] }));
    await expect(listTeams("org-1")).resolves.toEqual([team]);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/teams");
  });

  it("createTeam POSTs name/description", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: team }));
    await createTeam("org-1", { name: "Backend" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Backend" }),
    });
  });

  it("getTeam fetches /teams/:teamId", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: team }));
    await expect(getTeam("t-1")).resolves.toEqual(team);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/teams/t-1");
  });

  it("updateTeam PATCHes /teams/:teamId", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { ...team, name: "Platform" } }));
    await updateTeam("t-1", { name: "Platform" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/teams/t-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Platform" }),
    });
  });

  it("deleteTeam DELETEs /teams/:teamId", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteTeam("t-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/teams/t-1", { method: "DELETE" });
  });

  it("listTeamMembers fetches /teams/:teamId/members", async () => {
    const members = [{ teamId: "t-1", userId: "u-1" }];
    apiFetch.mockResolvedValue(jsonResponse({ data: members }));
    await expect(listTeamMembers("t-1")).resolves.toEqual(members);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/teams/t-1/members");
  });

  it("addTeamMember POSTs userId (no role — direct, org-membership-gated server-side)", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { teamId: "t-1", userId: "u-1" } }));
    await addTeamMember("t-1", { userId: "u-1" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/teams/t-1/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-1" }),
    });
  });

  it("removeTeamMember DELETEs /teams/:teamId/members/:userId", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await removeTeamMember("t-1", "u-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/teams/t-1/members/u-1", { method: "DELETE" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "not found" }, 404));
    await expect(getTeam("missing")).rejects.toBeInstanceOf(ApiError);
  });
});
