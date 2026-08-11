import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { createQueryWrapper, createTestQueryClient } from "../test-utils/react-query";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./api-client", () => ({ apiFetch }));

import { useRealtimeSync } from "./use-realtime-sync";
import { orgMemberKeys } from "./org-members-api";
import { invitationKeys } from "./invitations-api";
import { teamKeys } from "./teams-api";
import { roleKeys } from "./roles-api";
import { projectMemberKeys } from "./project-members-api";
import { projectTeamKeys, projectTeamMemberKeys } from "./project-teams-api";

function makeSseStream() {
  const encoder = new TextEncoder();
  let controllerRef!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
    },
  });
  return {
    stream,
    push: (frame: string) => controllerRef.enqueue(encoder.encode(frame)),
    close: () => controllerRef.close(),
  };
}

function pushDomainEvent(push: (frame: string) => void, event: Record<string, unknown>) {
  push(`event: domain\ndata: ${JSON.stringify(event)}\n\n`);
}

describe("useRealtimeSync", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("invalidates unread-count and the list as soon as the stream connects", async () => {
    const { stream } = makeSseStream();
    apiFetch.mockResolvedValue({ ok: true, body: stream });
    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { unmount } = renderHook(() => useRealtimeSync(), { wrapper: createQueryWrapper(queryClient) });

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["notifications", "unread-count"] }));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["notifications", "list"] });
    unmount();
  });

  it("invalidates again on a 'notification' event, but not on a 'ping'", async () => {
    const { stream, push } = makeSseStream();
    apiFetch.mockResolvedValue({ ok: true, body: stream });
    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { unmount } = renderHook(() => useRealtimeSync(), { wrapper: createQueryWrapper(queryClient) });

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(2)); // initial connect: unread-count + list
    invalidateSpy.mockClear();

    push("event: ping\ndata: {}\n\n");
    await new Promise((r) => setTimeout(r, 10));
    expect(invalidateSpy).not.toHaveBeenCalled();

    push('event: notification\ndata: {"id":"n-1"}\n\n');
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(2));

    unmount();
  });

  it.each([
    ["org_members", { orgId: "org-1" }, [orgMemberKeys.list("org-1")]],
    ["teams", { orgId: "org-1" }, [teamKeys.list("org-1")]],
    ["roles", { orgId: "org-1" }, [roleKeys.list("org-1")]],
    ["project_members", { projectId: "p-1" }, [projectMemberKeys.list("p-1")]],
    [
      "project_teams",
      { projectId: "p-1" },
      [projectTeamKeys.list("p-1"), projectTeamMemberKeys.list("p-1")],
    ],
  ] as const)("a '%s' domain event invalidates its mapped query keys", async (table, ids, expectedKeys) => {
    const { stream, push } = makeSseStream();
    apiFetch.mockResolvedValue({ ok: true, body: stream });
    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { unmount } = renderHook(() => useRealtimeSync(), { wrapper: createQueryWrapper(queryClient) });
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(2));
    invalidateSpy.mockClear();

    pushDomainEvent(push, { table, op: "UPDATE", orgId: null, projectId: null, ...ids });
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(expectedKeys.length));
    for (const queryKey of expectedKeys) {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey });
    }

    unmount();
  });

  it("an 'invitations' domain event invalidates both org and project invitation lists when both ids are present", async () => {
    const { stream, push } = makeSseStream();
    apiFetch.mockResolvedValue({ ok: true, body: stream });
    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { unmount } = renderHook(() => useRealtimeSync(), { wrapper: createQueryWrapper(queryClient) });
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(2));
    invalidateSpy.mockClear();

    pushDomainEvent(push, { table: "invitations", op: "UPDATE", orgId: "org-1", projectId: "p-1" });
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(2));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: invitationKeys.byOrg("org-1") });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: invitationKeys.byProject("p-1") });

    unmount();
  });

  it("retries with backoff when the initial connection fails", async () => {
    vi.useFakeTimers();
    apiFetch.mockResolvedValue({ ok: false, status: 500 });
    const queryClient = createTestQueryClient();

    const { unmount } = renderHook(() => useRealtimeSync(), { wrapper: createQueryWrapper(queryClient) });

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));

    unmount();
  });

  it("aborts the in-flight connection on unmount", async () => {
    let capturedSignal: AbortSignal | undefined;
    const { stream } = makeSseStream();
    apiFetch.mockImplementation((_path: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return Promise.resolve({ ok: true, body: stream });
    });
    const queryClient = createTestQueryClient();

    const { unmount } = renderHook(() => useRealtimeSync(), { wrapper: createQueryWrapper(queryClient) });

    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(capturedSignal?.aborted).toBe(false);

    unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });
});
