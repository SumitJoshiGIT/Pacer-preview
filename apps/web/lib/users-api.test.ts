import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { listUsers } from "./users-api";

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

  it("throws ApiError on a non-ok response", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "forbidden" }, 403));
    await expect(listUsers()).rejects.toBeInstanceOf(ApiError);
  });
});
