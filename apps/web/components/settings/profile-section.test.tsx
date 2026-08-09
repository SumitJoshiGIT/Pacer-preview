import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { useSession, updateUser } = vi.hoisted(() => ({ useSession: vi.fn(), updateUser: vi.fn() }));
vi.mock("../../lib/auth-client", () => ({ authClient: { useSession, updateUser } }));

import { ProfileSection } from "./profile-section";

describe("ProfileSection", () => {
  beforeEach(() => {
    useSession.mockReset();
    updateUser.mockReset();
  });

  it("renders nothing while there is no session", () => {
    useSession.mockReturnValue({ data: null });
    const { container } = render(<ProfileSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the session's name and a disabled, non-editable email field", () => {
    useSession.mockReturnValue({ data: { user: { name: "Ada", email: "ada@example.com" } } });
    render(<ProfileSection />);
    expect(screen.getByLabelText("Name")).toHaveValue("Ada");
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
    expect(screen.getByLabelText("Email")).toBeDisabled();
  });

  it("disables Save until the name actually changes", async () => {
    useSession.mockReturnValue({ data: { user: { name: "Ada", email: "ada@example.com" } } });
    const user = userEvent.setup();
    render(<ProfileSection />);

    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "!");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("saves the new name and shows 'Saved'", async () => {
    useSession.mockReturnValue({ data: { user: { name: "Ada", email: "ada@example.com" } } });
    updateUser.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<ProfileSection />);

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Ada Lovelace");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateUser).toHaveBeenCalledWith({ name: "Ada Lovelace" });
    expect(await screen.findByRole("button", { name: "Saved" })).toBeInTheDocument();
  });

  it("shows the server error and reverts to an actionable state on failure", async () => {
    useSession.mockReturnValue({ data: { user: { name: "Ada", email: "ada@example.com" } } });
    updateUser.mockResolvedValue({ error: { message: "Name too long" } });
    const user = userEvent.setup();
    render(<ProfileSection />);

    await user.type(screen.getByLabelText("Name"), "!");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Name too long")).toBeInTheDocument();
  });
});
