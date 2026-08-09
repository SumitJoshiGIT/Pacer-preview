import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { createQueryWrapper } from "../test-utils/react-query";

const { listUsers } = vi.hoisted(() => ({ listUsers: vi.fn() }));
vi.mock("./users-api", async () => {
  const actual = await vi.importActual<typeof import("./users-api")>("./users-api");
  return { ...actual, listUsers };
});

import { useUsersPicker } from "./use-users-picker";

describe("useUsersPicker", () => {
  beforeEach(() => {
    listUsers.mockReset();
  });

  it("fetches page 1 with the picker's 100-item ceiling", async () => {
    listUsers.mockResolvedValue({
      items: [{ id: "u-1", name: "Ada", email: "ada@example.com" }],
      page: 1,
      limit: 100,
      total: 1,
    });

    const { result } = renderHook(() => useUsersPicker(), { wrapper: createQueryWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(listUsers).toHaveBeenCalledWith({ page: 1, limit: 100 });
    expect(result.current.data?.items).toHaveLength(1);
  });
});
