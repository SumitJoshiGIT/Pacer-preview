import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { listProjectTasks } from "./tasks-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("listProjectTasks", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("fetches tasks scoped to the given project and unwraps the array", async () => {
    const tasks = [{ id: "t-1", projectId: "p-1", title: "Do the thing", status: "todo" as const }];
    apiFetch.mockResolvedValue(jsonResponse({ data: tasks }));

    await expect(listProjectTasks("p-1")).resolves.toEqual(tasks);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/projects/p-1/tasks");
  });

  it("throws ApiError on a non-ok response", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "not found" }, 404));
    await expect(listProjectTasks("missing")).rejects.toBeInstanceOf(ApiError);
  });
});
