import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { grantProjectTeam, listProjectTeams, revokeProjectTeam, updateProjectTeamGrant } from "./project-teams-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const grant = { projectId: "p-1", teamId: "t-1", role: "Contributor" };

describe("project-teams-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("listProjectTeams fetches /projects/:projectId/teams", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [grant] }));
    await expect(listProjectTeams("p-1")).resolves.toEqual([grant]);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/teams");
  });

  it("grantProjectTeam POSTs teamId and role", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: grant }));
    await grantProjectTeam("p-1", { teamId: "t-1", role: "Contributor" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId: "t-1", role: "Contributor" }),
    });
  });

  it("updateProjectTeamGrant PATCHes /projects/:projectId/teams/:teamId", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { ...grant, role: "Maintainer" } }));
    await updateProjectTeamGrant("p-1", "t-1", { role: "Maintainer" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/teams/t-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Maintainer" }),
    });
  });

  it("revokeProjectTeam DELETEs /projects/:projectId/teams/:teamId", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await revokeProjectTeam("p-1", "t-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/teams/t-1", { method: "DELETE" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "already granted" }, 409));
    await expect(grantProjectTeam("p-1", { teamId: "t-1", role: "Contributor" })).rejects.toBeInstanceOf(ApiError);
  });
});
