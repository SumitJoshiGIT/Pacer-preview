import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import {
  acceptInvitation,
  createOrgInvitation,
  createProjectInvitation,
  declineInvitation,
  listMyInvitations,
} from "./invitations-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const invitation = {
  id: "inv-1",
  scope: "org" as const,
  orgId: "org-1",
  invitedUserId: "u-1",
  invitedByUserId: "u-admin",
  role: "developer",
  status: "pending" as const,
};

describe("invitations-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("createOrgInvitation POSTs userId and role to /orgs/:orgId/invitations", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: invitation }));
    await createOrgInvitation("org-1", { userId: "u-1", role: "developer" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-1", role: "developer" }),
    });
  });

  it("createProjectInvitation POSTs userId and a free-text role to /projects/:projectId/invitations", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { ...invitation, scope: "project", projectId: "p-1", role: "Reviewer" } }));
    await createProjectInvitation("p-1", { userId: "u-2", role: "Reviewer" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-2", role: "Reviewer" }),
    });
  });

  it("listMyInvitations fetches /invitations", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [invitation] }));
    await expect(listMyInvitations()).resolves.toEqual([invitation]);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/invitations");
  });

  it("acceptInvitation POSTs to /invitations/:id/accept", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { ...invitation, status: "accepted" } }));
    await acceptInvitation("inv-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/invitations/inv-1/accept", { method: "POST" });
  });

  it("declineInvitation POSTs to /invitations/:id/decline", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { ...invitation, status: "declined" } }));
    await declineInvitation("inv-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/invitations/inv-1/decline", { method: "POST" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "already a member" }, 409));
    await expect(createOrgInvitation("org-1", { userId: "u-1", role: "developer" })).rejects.toBeInstanceOf(ApiError);
  });
});
