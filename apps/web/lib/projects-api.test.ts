import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import {
  createProject,
  deleteProject,
  getMyProjectPermissions,
  getProject,
  leaveProject,
  listProjects,
  updateProject,
} from "./projects-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("projects-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  describe("listProjects", () => {
    it("builds a query string including orgId when provided", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { items: [], page: 1, limit: 20, total: 0 } }));
      await listProjects({ page: 1, limit: 20, orgId: "org-1" });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects?page=1&limit=20&orgId=org-1");
    });

    it("omits orgId from the query string when undefined", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { items: [], page: 1, limit: 20, total: 0 } }));
      await listProjects({ page: 1, limit: 20 });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects?page=1&limit=20");
    });

    it("throws ApiError on failure", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ message: "boom" }, 500));
      await expect(listProjects()).rejects.toBeInstanceOf(ApiError);
    });
  });

  describe("getProject", () => {
    it("fetches by id and unwraps the data envelope", async () => {
      const project = { id: "p-1", orgId: "org-1", name: "API", status: "active" as const };
      apiFetch.mockResolvedValue(jsonResponse({ data: project }));
      await expect(getProject("p-1")).resolves.toEqual(project);
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1");
    });
  });

  describe("createProject", () => {
    it("POSTs including orgId", async () => {
      apiFetch.mockResolvedValue(
        jsonResponse({ data: { id: "p-1", orgId: "org-1", name: "API", status: "draft" } }),
      );
      await createProject({ orgId: "org-1", name: "API" });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: "org-1", name: "API" }),
      });
    });
  });

  describe("updateProject", () => {
    it("PATCHes without an orgId field, since the API rejects reassigning it", async () => {
      apiFetch.mockResolvedValue(
        jsonResponse({ data: { id: "p-1", orgId: "org-1", name: "API v2", status: "active" } }),
      );
      await updateProject("p-1", { name: "API v2", status: "active" });
      const [, init] = apiFetch.mock.calls[0];
      const body = JSON.parse(init.body as string);
      expect(body).toEqual({ name: "API v2", status: "active" });
      expect(body).not.toHaveProperty("orgId");
    });

    it("propagates the parsed error message on failure", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ message: "not found" }, 404));
      await expect(updateProject("missing", { name: "x" })).rejects.toThrow("not found");
    });
  });

  describe("deleteProject", () => {
    it("DELETEs the given project id", async () => {
      apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
      await expect(deleteProject("p-1")).resolves.toBeUndefined();
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1", { method: "DELETE" });
    });
  });

  describe("leaveProject", () => {
    it("POSTs to the leave endpoint", async () => {
      apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
      await expect(leaveProject("p-1")).resolves.toBeUndefined();
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/leave", { method: "POST" });
    });

    it("propagates the parsed error message on failure (e.g. not a direct member)", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ message: "You are not a member of this project" }, 404));
      await expect(leaveProject("p-1")).rejects.toThrow("You are not a member of this project");
    });
  });

  describe("getMyProjectPermissions", () => {
    it("fetches and unwraps the caller's effective permission keys", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: ["project:read", "project:manage"] }));
      await expect(getMyProjectPermissions("p-1")).resolves.toEqual(["project:read", "project:manage"]);
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/permissions");
    });
  });
});
