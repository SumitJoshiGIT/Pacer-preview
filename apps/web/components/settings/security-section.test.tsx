import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { changePassword } = vi.hoisted(() => ({ changePassword: vi.fn() }));
vi.mock("../../lib/auth-client", () => ({ authClient: { changePassword } }));

const { useLinkedAccounts } = vi.hoisted(() => ({ useLinkedAccounts: vi.fn() }));
vi.mock("../../lib/use-linked-accounts", () => ({ useLinkedAccounts }));

import { SecuritySection } from "./security-section";

describe("SecuritySection", () => {
  beforeEach(() => {
    changePassword.mockReset();
  });

  it("renders nothing while accounts are loading", () => {
    useLinkedAccounts.mockReturnValue({ accounts: null });
    const { container } = render(<SecuritySection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a provider-only message when there is no password credential", () => {
    useLinkedAccounts.mockReturnValue({ accounts: [{ id: "1", providerId: "google", accountId: "g1", createdAt: new Date() }] });
    render(<SecuritySection />);
    expect(screen.getByText(/signs in via google or github/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
  });

  it("shows the change-password form when a credential account exists", () => {
    useLinkedAccounts.mockReturnValue({ accounts: [{ id: "1", providerId: "credential", accountId: "c1", createdAt: new Date() }] });
    render(<SecuritySection />);
    expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    expect(screen.getByLabelText("New password")).toBeInTheDocument();
  });

  it("submits the password change and shows 'Changed'", async () => {
    useLinkedAccounts.mockReturnValue({ accounts: [{ id: "1", providerId: "credential", accountId: "c1", createdAt: new Date() }] });
    changePassword.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<SecuritySection />);

    await user.type(screen.getByLabelText("Current password"), "old-password");
    await user.type(screen.getByLabelText("New password"), "new-password-123");
    await user.click(screen.getByRole("button", { name: /change password/i }));

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old-password",
      newPassword: "new-password-123",
      revokeOtherSessions: true,
    });
    expect(await screen.findByRole("button", { name: "Changed" })).toBeInTheDocument();
  });

  it("respects unchecking 'sign out of other devices'", async () => {
    useLinkedAccounts.mockReturnValue({ accounts: [{ id: "1", providerId: "credential", accountId: "c1", createdAt: new Date() }] });
    changePassword.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<SecuritySection />);

    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByLabelText("Current password"), "old-password");
    await user.type(screen.getByLabelText("New password"), "new-password-123");
    await user.click(screen.getByRole("button", { name: /change password/i }));

    expect(changePassword).toHaveBeenCalledWith(
      expect.objectContaining({ revokeOtherSessions: false }),
    );
  });

  it("shows the server error message when changing the password fails", async () => {
    useLinkedAccounts.mockReturnValue({ accounts: [{ id: "1", providerId: "credential", accountId: "c1", createdAt: new Date() }] });
    changePassword.mockResolvedValue({ error: { message: "Incorrect current password" } });
    const user = userEvent.setup();
    render(<SecuritySection />);

    await user.type(screen.getByLabelText("Current password"), "wrong");
    await user.type(screen.getByLabelText("New password"), "new-password-123");
    await user.click(screen.getByRole("button", { name: /change password/i }));

    expect(await screen.findByText("Incorrect current password")).toBeInTheDocument();
  });
});
