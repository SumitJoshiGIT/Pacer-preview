import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { QueryClient } from "@tanstack/react-query";
import { createQueryWrapper, createTestQueryClient } from "@/test-utils/react-query";
import { orgMemberKeys } from "@/lib/org-members-api";
import { projectMemberKeys } from "@/lib/project-members-api";
import { invitationKeys } from "@/lib/invitations-api";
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

const projectInvitationNotification: Notification = {
  id: "n-3",
  type: "invitation",
  title: "You've been invited to join Project X",
  message: "Role: Contributor",
  read: false,
  invitation: {
    id: "inv-2",
    scope: "project",
    status: "pending",
    orgId: "org-1",
    projectId: "p-1",
    role: "Contributor",
  },
};

function renderList(client: QueryClient = createTestQueryClient()) {
  return render(<NotificationList />, { wrapper: createQueryWrapper(client) });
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

  it("invalidates the org's member and invitation lists locally when accepting an org invitation", async () => {
    listNotifications.mockResolvedValue([invitationNotification]);
    acceptInvitation.mockResolvedValue({ ...invitationNotification.invitation, status: "accepted" });
    const client = createTestQueryClient();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");
    const user = userEvent.setup();
    renderList(client);

    await screen.findByText("You've been invited to join Acme");
    await user.click(screen.getByRole("button", { name: "Accept" }));

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: orgMemberKeys.list("org-1") }));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: invitationKeys.byOrg("org-1") });
  });

  it("also invalidates the project's member and invitation lists when declining a project invitation", async () => {
    listNotifications.mockResolvedValue([projectInvitationNotification]);
    declineInvitation.mockResolvedValue({ ...projectInvitationNotification.invitation, status: "declined" });
    const client = createTestQueryClient();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");
    const user = userEvent.setup();
    renderList(client);

    await screen.findByText("You've been invited to join Project X");
    await user.click(screen.getByRole("button", { name: "Decline" }));

    await waitFor(() => expect(declineInvitation).toHaveBeenCalledWith("inv-2"));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: projectMemberKeys.list("p-1") });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: invitationKeys.byProject("p-1") });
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
