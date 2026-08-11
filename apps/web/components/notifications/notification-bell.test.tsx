import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";

const { getUnreadCount, listNotifications } = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
}));
vi.mock("@/lib/notifications-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/notifications-api")>("@/lib/notifications-api");
  return { ...actual, getUnreadCount, listNotifications };
});

import { NotificationBell } from "./notification-bell";

function renderBell() {
  return render(<NotificationBell />, { wrapper: createQueryWrapper() });
}

describe("NotificationBell", () => {
  beforeEach(() => {
    getUnreadCount.mockReset();
    listNotifications.mockReset();
    listNotifications.mockResolvedValue([]);
  });

  it("renders no badge when there are no unread notifications", async () => {
    getUnreadCount.mockResolvedValue(0);
    renderBell();

    await waitFor(() => expect(getUnreadCount).toHaveBeenCalled());
    expect(screen.queryByText(/^\d/)).not.toBeInTheDocument();
  });

  it("shows the unread count on the badge", async () => {
    getUnreadCount.mockResolvedValue(3);
    renderBell();

    expect(await screen.findByText("3")).toBeInTheDocument();
  });

  it("caps the badge at 9+", async () => {
    getUnreadCount.mockResolvedValue(42);
    renderBell();

    expect(await screen.findByText("9+")).toBeInTheDocument();
  });

  it("opens the inbox sheet with the notification list on click", async () => {
    getUnreadCount.mockResolvedValue(1);
    listNotifications.mockResolvedValue([]);
    const user = userEvent.setup();
    renderBell();

    await user.click(screen.getByRole("button", { name: "Notifications" }));

    expect(await screen.findByRole("heading", { name: "Inbox" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/dashboard/inbox");
  });
});
