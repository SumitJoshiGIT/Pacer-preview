import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { useRealtimeSync } = vi.hoisted(() => ({ useRealtimeSync: vi.fn() }));
vi.mock("@/lib/use-realtime-sync", () => ({ useRealtimeSync }));

import { RealtimeSyncProvider } from "./realtime-sync-provider";

describe("RealtimeSyncProvider", () => {
  it("starts the realtime sync hook and renders its children unchanged", () => {
    render(
      <RealtimeSyncProvider>
        <p>dashboard content</p>
      </RealtimeSyncProvider>,
    );

    expect(useRealtimeSync).toHaveBeenCalled();
    expect(screen.getByText("dashboard content")).toBeInTheDocument();
  });
});
