import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "./api-client";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", async () => {
  const actual = await vi.importActual<typeof import("./api-client")>("./api-client");
  return { ...actual, apiFetch };
});

import { getUnreadCount, listNotifications, markNotificationRead } from "./notifications-api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("notifications-api", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("listNotifications fetches /notifications and returns the array as-is", async () => {
    const notifications = [{ id: "n-1", type: "info" as const, title: "Hi", message: "msg", read: false }];
    apiFetch.mockResolvedValue(jsonResponse({ data: notifications }));
    await expect(listNotifications()).resolves.toEqual(notifications);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/notifications");
  });

  it("getUnreadCount unwraps {count}", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { count: 3 } }));
    await expect(getUnreadCount()).resolves.toBe(3);
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/notifications/unread-count");
  });

  it("markNotificationRead PATCHes /notifications/:id/read", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ data: { id: "n-1", type: "info", title: "Hi", message: "msg", read: true } }));
    await markNotificationRead("n-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/notifications/n-1/read", { method: "PATCH" });
  });

  it("propagates ApiError on failure", async () => {
    apiFetch.mockResolvedValue(jsonResponse({ message: "not found" }, 404));
    await expect(markNotificationRead("missing")).rejects.toBeInstanceOf(ApiError);
  });
});
