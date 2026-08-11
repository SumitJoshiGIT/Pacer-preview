import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { signInEmail, sendVerificationEmail, useSession } = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  sendVerificationEmail: vi.fn(),
  useSession: vi.fn(),
}));
vi.mock("../../lib/auth-client", () => ({
  authClient: {
    signIn: { email: signInEmail, social: vi.fn(), magicLink: vi.fn() },
    sendVerificationEmail,
    useSession,
  },
}));

const { push, replace } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

import LoginPage from "./page";

describe("LoginPage", () => {
  beforeEach(() => {
    signInEmail.mockReset();
    sendVerificationEmail.mockReset();
    push.mockReset();
    replace.mockReset();
    // Logged-out by default so the form renders instead of the
    // already-authenticated redirect-to-dashboard branch.
    useSession.mockReturnValue({ data: null, isPending: false });
  });

  it("logs in and redirects to the dashboard on success", async () => {
    signInEmail.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(signInEmail).toHaveBeenCalledWith({ email: "ada@example.com", password: "password123" });
    expect(push).toHaveBeenCalledWith("/dashboard");
  });

  it("shows the server error and does not redirect on invalid credentials", async () => {
    signInEmail.mockResolvedValue({ error: { message: "Invalid email or password" } });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("switches to the unverified-email panel with a resend option", async () => {
    signInEmail.mockResolvedValue({ error: { message: "Email not verified" } });
    sendVerificationEmail.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText(/ada@example.com hasn't been verified yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /resend email/i }));
    expect(sendVerificationEmail).toHaveBeenCalledWith({
      email: "ada@example.com",
      callbackURL: `${window.location.origin}/dashboard`,
    });
    expect(await screen.findByRole("button", { name: "Sent" })).toBeInTheDocument();
  });

  it("links to the signup page", () => {
    render(<LoginPage />);
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
  });

  it("redirects to the dashboard instead of rendering the form when already signed in", () => {
    useSession.mockReturnValue({ data: { user: { email: "ada@example.com" } }, isPending: false });
    render(<LoginPage />);

    expect(replace).toHaveBeenCalledWith("/dashboard");
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
  });

  it("renders nothing while the session is still pending", () => {
    useSession.mockReturnValue({ data: null, isPending: true });
    const { container } = render(<LoginPage />);

    expect(replace).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
