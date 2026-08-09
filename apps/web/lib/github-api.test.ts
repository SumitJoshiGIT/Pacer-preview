import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import {
  addRepository,
  getCandidates,
  getEvents,
  getInstallUrl,
  getRepository,
  removeRepository,
} from "./github-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("github-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("getInstallUrl returns the install url string", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { url: "https://github.com/apps/aether/installations/new" } }));
    await expect(getInstallUrl("p-1")).resolves.toBe("https://github.com/apps/aether/installations/new");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/github/install-url");
  });

  it("getCandidates fetches repo candidates for the project", async () => {
    const candidates = [{ githubRepoId: "1", fullName: "org/repo", installationId: "10" }];
    apiFetch.mockResolvedValue(jsonResponse({ data: candidates }));
    await expect(getCandidates("p-1")).resolves.toEqual(candidates);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/github/candidates");
  });

  it("getEvents defaults the limit to 20 when not specified", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [] }));
    await getEvents("p-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/github/events?limit=20");
  });

  it("getEvents honors an explicit limit", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: [] }));
    await getEvents("p-1", 50);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/github/events?limit=50");
  });

  it("getRepository returns null when no repository is connected", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: null }));
    await expect(getRepository("p-1")).resolves.toBeNull();
  });

  it("addRepository POSTs the candidate to attach", async () => {
    const candidate = { githubRepoId: "1", fullName: "org/repo", installationId: "10" };
    apiFetch.mockResolvedValue(
      jsonResponse({ data: { id: "repo-1", projectId: "p-1", state: "connected", ...candidate } }),
    );
    await addRepository("p-1", candidate);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/repository", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(candidate),
    });
  });

  it("removeRepository DELETEs the project's repository", async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await removeRepository("p-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/repository", { method: "DELETE" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "GitHub API unavailable" }, 502));
    await expect(getInstallUrl("p-1")).rejects.toBeInstanceOf(ApiError);
  });
});
