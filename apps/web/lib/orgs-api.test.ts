import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { createOrg, deleteOrg, getMyOrgPermissions, getOrg, listOrgs, updateOrg } from "./orgs-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("orgs-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  describe("listOrgs", () => {
    it("requests with no query string when params are omitted", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { items: [], page: 1, limit: 20, total: 0 } }));
      await listOrgs();
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs");
    });

    it("builds a query string from provided params, skipping undefined values", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { items: [], page: 2, limit: 10, total: 0 } }));
      await listOrgs({ page: 2, limit: 10 });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs?page=2&limit=10");
    });

    it("unwraps and returns the paginated data envelope", async () => {
      const payload = { items: [{ id: "1", name: "Acme", slug: "acme" }], page: 1, limit: 20, total: 1 };
      apiFetch.mockResolvedValue(jsonResponse({ data: payload }));
      await expect(listOrgs()).resolves.toEqual(payload);
    });

    it("throws ApiError when the response is not ok", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ message: "Unauthorized" }, 401));
      await expect(listOrgs()).rejects.toBeInstanceOf(ApiError);
    });
  });

  describe("getOrg", () => {
    it("requests the org by id and unwraps it", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { id: "org-1", name: "Acme", slug: "acme" } }));
      await expect(getOrg("org-1")).resolves.toEqual({ id: "org-1", name: "Acme", slug: "acme" });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1");
    });
  });

  describe("createOrg", () => {
    it("POSTs the input as a JSON body", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { id: "org-1", name: "Acme", slug: "acme" } }));
      await createOrg({ name: "Acme", slug: "acme" });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Acme", slug: "acme" }),
      });
    });

    it("propagates the parsed error message on failure", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ message: "slug already taken" }, 409));
      await expect(createOrg({ name: "Acme" })).rejects.toThrow("slug already taken");
    });
  });

  describe("updateOrg", () => {
    it("PATCHes the given org id with only the provided fields", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: { id: "org-1", name: "New name", slug: "acme" } }));
      await updateOrg("org-1", { name: "New name" });
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "New name" }),
      });
    });
  });

  describe("deleteOrg", () => {
    it("DELETEs the given org id and returns nothing", async () => {
      apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
      await expect(deleteOrg("org-1")).resolves.toBeUndefined();
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1", { method: "DELETE" });
    });
  });

  describe("getMyOrgPermissions", () => {
    it("requests and unwraps the caller's effective permission keys", async () => {
      apiFetch.mockResolvedValue(jsonResponse({ data: ["org:read", "org:ai:manage"] }));
      await expect(getMyOrgPermissions("org-1")).resolves.toEqual(["org:read", "org:ai:manage"]);
      expect(apiFetch).toHaveBeenCalledWith("/api/v1/orgs/org-1/permissions");
    });
  });
});
