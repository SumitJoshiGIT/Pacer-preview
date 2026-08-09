import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { signInMagicLink } = vi.hoisted(() => ({ signInMagicLink: vi.fn() }));
vi.mock("../lib/auth-client", () => ({
  authClient: { signIn: { magicLink: signInMagicLink } },
}));

import { MagicLinkForm } from "./magic-link-form";

describe("MagicLinkForm", () => {
  beforeEach(() => {
    signInMagicLink.mockReset();
  });

  it("sends the magic link with an absolute callback URL and shows the sent state", async () => {
    signInMagicLink.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<MagicLinkForm />);

    await user.type(screen.getByPlaceholderText("you@example.com"), "ada@example.com");
    await user.click(screen.getByRole("button", { name: /email me a link/i }));

    expect(signInMagicLink).toHaveBeenCalledWith({
      email: "ada@example.com",
      callbackURL: `${window.location.origin}/dashboard`,
    });
    expect(await screen.findByText(/check ada@example.com for a sign-in link/i)).toBeInTheDocument();
  });

  it("shows the server's error message and stays on the form when sending fails", async () => {
    signInMagicLink.mockResolvedValue({ error: { message: "Too many requests" } });
    const user = userEvent.setup();
    render(<MagicLinkForm />);

    await user.type(screen.getByPlaceholderText("you@example.com"), "ada@example.com");
    await user.click(screen.getByRole("button", { name: /email me a link/i }));

    expect(await screen.findByText("Too many requests")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("you@example.com")).toBeInTheDocument();
  });

  it("falls back to a generic error message when none is provided", async () => {
    signInMagicLink.mockResolvedValue({ error: {} });
    const user = userEvent.setup();
    render(<MagicLinkForm />);

    await user.type(screen.getByPlaceholderText("you@example.com"), "ada@example.com");
    await user.click(screen.getByRole("button", { name: /email me a link/i }));

    expect(await screen.findByText("Could not send the link")).toBeInTheDocument();
  });
});
