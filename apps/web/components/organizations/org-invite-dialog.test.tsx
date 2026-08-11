import { useState } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { User } from "@/lib/users-api";

const { createOrgInvitation } = vi.hoisted(() => ({ createOrgInvitation: vi.fn() }));
vi.mock("@/lib/invitations-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/invitations-api")>("@/lib/invitations-api");
  return { ...actual, createOrgInvitation };
});

const { listUsers } = vi.hoisted(() => ({ listUsers: vi.fn() }));
vi.mock("@/lib/users-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/users-api")>("@/lib/users-api");
  return { ...actual, listUsers };
});

import { OrgInviteDialog } from "./org-invite-dialog";

const user: User = { id: "u-1", name: "Grace Hopper", email: "grace@example.com", handle: "grace" };

const baseProps = {
  orgId: "org-1",
  orgName: "Acme",
  open: true,
  onOpenChange: vi.fn(),
  existingMemberIds: [] as string[],
};

function renderDialog(props: Partial<typeof baseProps> = {}) {
  return render(<OrgInviteDialog {...baseProps} {...props} />, { wrapper: createQueryWrapper() });
}

describe("OrgInviteDialog", () => {
  beforeEach(() => {
    createOrgInvitation.mockReset();
    listUsers.mockReset();
    listUsers.mockResolvedValue({ items: [user], page: 1, limit: 20, total: 1 });
    baseProps.onOpenChange.mockReset();
  });

  it("renders the org name and defaults the role to developer", () => {
    renderDialog();
    expect(screen.getByText("Invite to Acme")).toBeInTheDocument();
    expect(screen.getByText("developer")).toBeInTheDocument();
  });

  it("disables Send invite until a person is selected", async () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Send invite" })).toBeDisabled();

    const user1 = userEvent.setup();
    await user1.click(screen.getByText("Search by name, email, or handle...").closest("button")!);
    await user1.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "grace");
    await user1.click(await screen.findByText("Grace Hopper"));

    expect(screen.getByRole("button", { name: "Send invite" })).toBeEnabled();
  });

  it("sends an invitation with the selected user and role", async () => {
    createOrgInvitation.mockResolvedValue({
      id: "inv-1",
      scope: "org",
      orgId: "org-1",
      invitedUserId: "u-1",
      invitedByUserId: "u-2",
      role: "developer",
      status: "pending",
    });
    const onOpenChange = vi.fn();
    const user1 = userEvent.setup();
    renderDialog({ onOpenChange });

    await user1.click(screen.getByText("Search by name, email, or handle...").closest("button")!);
    await user1.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "grace");
    await user1.click(await screen.findByText("Grace Hopper"));
    await user1.click(screen.getByRole("button", { name: "Send invite" }));

    await waitFor(() => expect(createOrgInvitation).toHaveBeenCalledWith("org-1", { userId: "u-1", role: "developer" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("shows an error message when the invite fails", async () => {
    const { ApiError } = await import("@/lib/api-client");
    createOrgInvitation.mockRejectedValue(new ApiError("Already invited.", 409));
    const user1 = userEvent.setup();
    renderDialog();

    await user1.click(screen.getByText("Search by name, email, or handle...").closest("button")!);
    await user1.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "grace");
    await user1.click(await screen.findByText("Grace Hopper"));
    await user1.click(screen.getByRole("button", { name: "Send invite" }));

    expect(await screen.findByText("Already invited.")).toBeInTheDocument();
  });

  it("resets the form when the dialog is closed and reopened", async () => {
    // Owns `open` itself, same as OrgDetailSection's MembersTab does — the
    // dialog only resets on a close that actually round-trips through
    // onOpenChange (Escape, overlay click, ...), not on a parent re-render
    // that merely flips the `open` prop without going through that handler.
    function Wrapper() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            reopen
          </button>
          <OrgInviteDialog {...baseProps} open={open} onOpenChange={setOpen} />
        </>
      );
    }

    const user1 = userEvent.setup();
    render(<Wrapper />, { wrapper: createQueryWrapper() });

    await user1.click(screen.getByText("Search by name, email, or handle...").closest("button")!);
    await user1.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "grace");
    await user1.click(await screen.findByText("Grace Hopper"));
    expect(screen.getByRole("button", { name: "Send invite" })).toBeEnabled();

    await user1.keyboard("{Escape}");
    await user1.click(screen.getByRole("button", { name: "reopen" }));

    expect(screen.getByRole("button", { name: "Send invite" })).toBeDisabled();
  });
});
