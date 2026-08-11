import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { signUpEmail, useSession } = vi.hoisted(() => ({ signUpEmail: vi.fn(), useSession: vi.fn() }));
vi.mock("../../lib/auth-client", () => ({
  authClient: {
    signUp: { email: signUpEmail },
    signIn: { social: vi.fn(), magicLink: vi.fn() },
    useSession,
  },
}));

const { push, replace } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

import SignupPage from "./page";

describe("SignupPage", () => {
  beforeEach(() => {
    signUpEmail.mockReset();
    push.mockReset();
    replace.mockReset();
    // Logged-out by default so the form renders instead of the
    // already-authenticated redirect-to-dashboard branch.
    useSession.mockReturnValue({ data: null, isPending: false });
  });

  it("submits name/email/password with an absolute callback URL", async () => {
    signUpEmail.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<SignupPage />);

    await user.type(screen.getByLabelText("Name"), "Ada Lovelace");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign up" }));

    expect(signUpEmail).toHaveBeenCalledWith({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "password123",
      callbackURL: `${window.location.origin}/dashboard`,
    });
  });

  it("shows the verify-your-account message after a successful sign-up", async () => {
    signUpEmail.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<SignupPage />);

    await user.type(screen.getByLabelText("Name"), "Ada");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByText(/check ada@example.com to verify your account/i)).toBeInTheDocument();
  });

  it("shows the server error and stays on the form when sign-up fails", async () => {
    signUpEmail.mockResolvedValue({ error: { message: "Email already registered" } });
    const user = userEvent.setup();
    render(<SignupPage />);

    await user.type(screen.getByLabelText("Name"), "Ada");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByText("Email already registered")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
  });

  it("links to the login page", () => {
    render(<SignupPage />);
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });

  it("redirects to the dashboard instead of rendering the form when already signed in", () => {
    useSession.mockReturnValue({ data: { user: { email: "ada@example.com" } }, isPending: false });
    render(<SignupPage />);

    expect(replace).toHaveBeenCalledWith("/dashboard");
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("renders nothing while the session is still pending", () => {
    useSession.mockReturnValue({ data: null, isPending: true });
    const { container } = render(<SignupPage />);

    expect(replace).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
