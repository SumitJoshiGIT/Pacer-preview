import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { getMe, listUsers, updateMe } from "./users-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("listUsers", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("builds a query string from params and unwraps the paginated result", async () => {
    const payload = { items: [{ id: "u-1", name: "Ada", email: "ada@example.com" }], page: 1, limit: 100, total: 1 };
    apiFetch.mockResolvedValue(jsonResponse({ data: payload }));

    await expect(listUsers({ page: 1, limit: 100 })).resolves.toEqual(payload);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/users?page=1&limit=100");
  });

  it("requests with no query string when called with no params", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { items: [], page: 1, limit: 20, total: 0 } }));
    await listUsers();
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/users");
  });

  it("includes search in the query string", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { items: [], page: 1, limit: 20, total: 0 } }));
    await listUsers({ search: "sumit" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/users?search=sumit");
  });

  it("throws ApiError on a non-ok response", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "forbidden" }, 403));
    await expect(listUsers()).rejects.toBeInstanceOf(ApiError);
  });
});

describe("getMe / updateMe", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("getMe fetches the caller's own profile", async () => {
    const user = { id: "u-1", name: "Ada", email: "ada@example.com", handle: "ada" };
    apiFetch.mockResolvedValue(jsonResponse({ data: user }));
    await expect(getMe()).resolves.toEqual(user);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/users/me");
  });

  it("updateMe PATCHes /users/me with the given fields", async () => {
    const user = { id: "u-1", name: "Ada", email: "ada@example.com", handle: "ada-lovelace" };
    apiFetch.mockResolvedValue(jsonResponse({ data: user }));
    await updateMe({ handle: "ada-lovelace" });
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/users/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle: "ada-lovelace" }),
    });
  });
});
