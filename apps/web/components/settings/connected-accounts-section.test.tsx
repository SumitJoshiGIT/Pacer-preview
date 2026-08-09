import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { linkSocial, unlinkAccount } = vi.hoisted(() => ({ linkSocial: vi.fn(), unlinkAccount: vi.fn() }));
vi.mock("../../lib/auth-client", () => ({ authClient: { linkSocial, unlinkAccount } }));

const { useLinkedAccounts } = vi.hoisted(() => ({ useLinkedAccounts: vi.fn() }));
vi.mock("../../lib/use-linked-accounts", () => ({ useLinkedAccounts }));

import { ConnectedAccountsSection } from "./connected-accounts-section";

describe("ConnectedAccountsSection", () => {
  const refetch = vi.fn();

  beforeEach(() => {
    linkSocial.mockReset();
    unlinkAccount.mockReset();
    refetch.mockReset();
  });

  it("renders nothing while accounts are loading", () => {
    useLinkedAccounts.mockReturnValue({ accounts: null, refetch });
    const { container } = render(<ConnectedAccountsSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows 'Connect' for providers with no linked account", () => {
    useLinkedAccounts.mockReturnValue({ accounts: [], refetch });
    render(<ConnectedAccountsSection />);
    expect(screen.getAllByRole("button", { name: "Connect" })).toHaveLength(2);
  });

  it("shows 'Connected' badge and a Disconnect button for a linked provider", () => {
    useLinkedAccounts.mockReturnValue({
      accounts: [{ id: "1", providerId: "google", accountId: "g1", createdAt: new Date() }],
      refetch,
    });
    render(<ConnectedAccountsSection />);
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("disables Disconnect when it's the only linked account (would be the last one)", () => {
    useLinkedAccounts.mockReturnValue({
      accounts: [{ id: "1", providerId: "google", accountId: "g1", createdAt: new Date() }],
      refetch,
    });
    render(<ConnectedAccountsSection />);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeDisabled();
  });

  it("enables Disconnect once more than one account is linked", () => {
    useLinkedAccounts.mockReturnValue({
      accounts: [
        { id: "1", providerId: "google", accountId: "g1", createdAt: new Date() },
        { id: "2", providerId: "github", accountId: "gh1", createdAt: new Date() },
      ],
      refetch,
    });
    render(<ConnectedAccountsSection />);
    expect(screen.getAllByRole("button", { name: "Disconnect" })[0]).toBeEnabled();
  });

  it("connects a provider with an absolute settings-page callback URL", async () => {
    useLinkedAccounts.mockReturnValue({ accounts: [], refetch });
    const user = userEvent.setup();
    render(<ConnectedAccountsSection />);

    await user.click(screen.getAllByRole("button", { name: "Connect" })[0]);
    expect(linkSocial).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: `${window.location.origin}/dashboard/settings`,
    });
  });

  it("disconnects a provider and refetches on success", async () => {
    useLinkedAccounts.mockReturnValue({
      accounts: [
        { id: "1", providerId: "google", accountId: "g1", createdAt: new Date() },
        { id: "2", providerId: "github", accountId: "gh1", createdAt: new Date() },
      ],
      refetch,
    });
    unlinkAccount.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<ConnectedAccountsSection />);

    await user.click(screen.getAllByRole("button", { name: "Disconnect" })[0]);
    await waitFor(() => expect(unlinkAccount).toHaveBeenCalledWith({ providerId: "google" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("shows an error message and does not refetch when disconnecting fails", async () => {
    useLinkedAccounts.mockReturnValue({
      accounts: [
        { id: "1", providerId: "google", accountId: "g1", createdAt: new Date() },
        { id: "2", providerId: "github", accountId: "gh1", createdAt: new Date() },
      ],
      refetch,
    });
    unlinkAccount.mockResolvedValue({ error: { message: "Cannot unlink last account" } });
    const user = userEvent.setup();
    render(<ConnectedAccountsSection />);

    await user.click(screen.getAllByRole("button", { name: "Disconnect" })[0]);
    expect(await screen.findByText("Cannot unlink last account")).toBeInTheDocument();
    expect(refetch).not.toHaveBeenCalled();
  });
});
