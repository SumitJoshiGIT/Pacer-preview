import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Notification } from "@/lib/notifications-api";

const { listNotifications, markNotificationRead } = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
}));
vi.mock("@/lib/notifications-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/notifications-api")>("@/lib/notifications-api");
  return { ...actual, listNotifications, markNotificationRead };
});

const { acceptInvitation, declineInvitation } = vi.hoisted(() => ({
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
}));
vi.mock("@/lib/invitations-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/invitations-api")>("@/lib/invitations-api");
  return { ...actual, acceptInvitation, declineInvitation };
});

import { NotificationList } from "./notification-list";

const infoNotification: Notification = {
  id: "n-1",
  type: "info",
  title: "Welcome",
  message: "Thanks for joining.",
  read: false,
};

const invitationNotification: Notification = {
  id: "n-2",
  type: "invitation",
  title: "You've been invited to join Acme",
  message: "Role: developer",
  read: false,
  invitation: { id: "inv-1", scope: "org", status: "pending", orgId: "org-1", role: "developer" },
};

function renderList() {
  return render(<NotificationList />, { wrapper: createQueryWrapper() });
}

describe("NotificationList", () => {
  beforeEach(() => {
    listNotifications.mockReset();
    markNotificationRead.mockReset();
    acceptInvitation.mockReset();
    declineInvitation.mockReset();
  });

  it("shows an empty state when there are no notifications", async () => {
    listNotifications.mockResolvedValue([]);
    renderList();
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument();
  });

  it("renders plain info notifications and marks them read on click", async () => {
    listNotifications.mockResolvedValue([infoNotification]);
    markNotificationRead.mockResolvedValue({ ...infoNotification, read: true });
    const user = userEvent.setup();
    renderList();

    const title = await screen.findByText("Welcome");
    await user.click(title.closest("li")!);

    await waitFor(() => expect(markNotificationRead).toHaveBeenCalledWith("n-1"));
  });

  it("renders invitation notifications with Accept/Decline buttons", async () => {
    listNotifications.mockResolvedValue([invitationNotification]);
    renderList();

    await screen.findByText("You've been invited to join Acme");
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
  });

  it("accepts an invitation", async () => {
    listNotifications.mockResolvedValue([invitationNotification]);
    acceptInvitation.mockResolvedValue({ ...invitationNotification.invitation, status: "accepted" });
    const user = userEvent.setup();
    renderList();

    await screen.findByText("You've been invited to join Acme");
    await user.click(screen.getByRole("button", { name: "Accept" }));

    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledWith("inv-1"));
  });

  it("declines an invitation", async () => {
    listNotifications.mockResolvedValue([invitationNotification]);
    declineInvitation.mockResolvedValue({ ...invitationNotification.invitation, status: "declined" });
    const user = userEvent.setup();
    renderList();

    await screen.findByText("You've been invited to join Acme");
    await user.click(screen.getByRole("button", { name: "Decline" }));

    await waitFor(() => expect(declineInvitation).toHaveBeenCalledWith("inv-1"));
  });

  it("shows a status badge instead of actions once an invitation is no longer pending", async () => {
    listNotifications.mockResolvedValue([
      { ...invitationNotification, invitation: { ...invitationNotification.invitation!, status: "accepted" } },
    ]);
    renderList();

    await screen.findByText("You've been invited to join Acme");
    expect(screen.getByText("accepted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeInTheDocument();
  });
});
