import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { listAccounts } = vi.hoisted(() => ({ listAccounts: vi.fn() }));
vi.mock("./auth-client", () => ({
  authClient: { listAccounts },
}));

import { useLinkedAccounts } from "./use-linked-accounts";

describe("useLinkedAccounts", () => {
  beforeEach(() => {
    listAccounts.mockReset();
  });

  it("starts with null accounts, then populates them after the initial fetch", async () => {
    listAccounts.mockResolvedValue({
      data: [{ id: "a-1", providerId: "google", accountId: "g-1", createdAt: new Date() }],
    });

    const { result } = renderHook(() => useLinkedAccounts());

    expect(result.current.accounts).toBeNull();
    await waitFor(() => expect(result.current.accounts).not.toBeNull());
    expect(result.current.accounts).toHaveLength(1);
  });

  it("falls back to an empty array when the API returns no data", async () => {
    listAccounts.mockResolvedValue({ data: null });

    const { result } = renderHook(() => useLinkedAccounts());

    await waitFor(() => expect(result.current.accounts).toEqual([]));
  });

  it("refetch() re-invokes listAccounts and updates state", async () => {
    listAccounts.mockResolvedValue({ data: [] });
    const { result } = renderHook(() => useLinkedAccounts());
    await waitFor(() => expect(result.current.accounts).toEqual([]));

    listAccounts.mockResolvedValue({
      data: [{ id: "a-1", providerId: "github", accountId: "gh-1", createdAt: new Date() }],
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.accounts).toHaveLength(1);
    expect(listAccounts).toHaveBeenCalledTimes(2);
  });
});
