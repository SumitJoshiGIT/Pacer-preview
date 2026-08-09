import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { createQueryWrapper } from "../test-utils/react-query";

const { listOrgs } = vi.hoisted(() => ({ listOrgs: vi.fn() }));
vi.mock("./orgs-api", async () => {
  const actual = await vi.importActual<typeof import("./orgs-api")>("./orgs-api");
  return { ...actual, listOrgs };
});

import { useOrgsPicker } from "./use-orgs-picker";

describe("useOrgsPicker", () => {
  beforeEach(() => {
    listOrgs.mockReset();
  });

  it("fetches page 1 with the picker's 100-item ceiling", async () => {
    listOrgs.mockResolvedValue({ items: [{ id: "org-1", name: "Acme", slug: "acme" }], page: 1, limit: 100, total: 1 });

    const { result } = renderHook(() => useOrgsPicker(), { wrapper: createQueryWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(listOrgs).toHaveBeenCalledWith({ page: 1, limit: 100 });
    expect(result.current.data?.items).toHaveLength(1);
  });

  it("surfaces a failed fetch as isError", async () => {
    listOrgs.mockRejectedValue(new Error("network down"));

    const { result } = renderHook(() => useOrgsPicker(), { wrapper: createQueryWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
