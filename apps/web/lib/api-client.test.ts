import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, clearCachedToken, throwIfNotOk, ApiError } from "./api-client";

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

describe("apiFetch", () => {
  beforeEach(() => {
    clearCachedToken();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches a token first, then calls the target route with a bearer header", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "tok-1" })) // /auth/token
      .mockResolvedValueOnce(jsonResponse({ data: [] })); // target route

    await apiFetch("/api/v1/orgs");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/v1/auth/token");
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toContain("/api/v1/orgs");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-1");
  });

  it("reuses the cached token across calls instead of refetching it", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "tok-1" }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));

    await apiFetch("/api/v1/orgs");
    await apiFetch("/api/v1/projects");

    // 1 token fetch + 2 target fetches, not 2 token fetches + 2 target fetches
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("throws when the token endpoint itself is not ok", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));

    await expect(apiFetch("/api/v1/orgs")).rejects.toThrow("Not authenticated");
  });

  it("refetches the token once and retries after a 401, then returns the retried response", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "stale" })) // initial token fetch
      .mockResolvedValueOnce(new Response(null, { status: 401 })) // target route rejects stale token
      .mockResolvedValueOnce(jsonResponse({ token: "fresh" })) // refetch token
      .mockResolvedValueOnce(jsonResponse({ data: "ok" })); // retried target route

    const res = await apiFetch("/api/v1/orgs");

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const retryInit = fetchMock.mock.calls[3][1];
    expect((retryInit.headers as Record<string, string>).Authorization).toBe("Bearer fresh");
    expect(await res.json()).toEqual({ data: "ok" });
  });

  it("does not retry non-401 error statuses", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "tok-1" }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));

    const res = await apiFetch("/api/v1/orgs");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(500);
  });

  it("preserves caller-supplied init (method, body, extra headers)", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "tok-1" }))
      .mockResolvedValueOnce(jsonResponse({ data: {} }));

    await apiFetch("/api/v1/orgs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Acme" }),
    });

    const [, init] = fetchMock.mock.calls[1];
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ name: "Acme" }));
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });
});

describe("clearCachedToken", () => {
  beforeEach(() => {
    clearCachedToken();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forces the next apiFetch call to refetch a token", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "tok-1" }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));

    await apiFetch("/api/v1/orgs");
    clearCachedToken();

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "tok-2" }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));

    await apiFetch("/api/v1/orgs");

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[2][0]).toContain("/api/v1/auth/token");
  });
});

describe("throwIfNotOk", () => {
  it("resolves without throwing for an ok response", async () => {
    await expect(throwIfNotOk(jsonResponse({ data: "fine" }))).resolves.toBeUndefined();
  });

  it("throws an ApiError with the parsed message and status for a non-ok response", async () => {
    const res = jsonResponse({ message: "Org not found" }, { status: 404 });
    await expect(throwIfNotOk(res)).rejects.toMatchObject({
      name: "ApiError",
      message: "Org not found",
      statusCode: 404,
    });
  });

  it("joins array-shaped validation messages with a comma", async () => {
    const res = jsonResponse({ message: ["name must not be empty", "slug is invalid"] }, { status: 400 });
    await expect(throwIfNotOk(res)).rejects.toThrow("name must not be empty, slug is invalid");
  });

  it("falls back to statusText when the body has no message", async () => {
    const res = new Response(null, { status: 500, statusText: "Internal Server Error" });
    await expect(throwIfNotOk(res)).rejects.toThrow("Internal Server Error");
  });

  it("falls back to statusText when the body is not valid JSON", async () => {
    const res = new Response("not json", { status: 502, statusText: "Bad Gateway" });
    await expect(throwIfNotOk(res)).rejects.toThrow("Bad Gateway");
  });

  it("is an instance of ApiError carrying the status code", async () => {
    const res = jsonResponse({ message: "nope" }, { status: 403 });
    try {
      await throwIfNotOk(res);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).statusCode).toBe(403);
    }
  });
});
