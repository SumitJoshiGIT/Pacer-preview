import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { signInEmail, sendVerificationEmail } = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));
vi.mock("../../lib/auth-client", () => ({
  authClient: {
    signIn: { email: signInEmail, social: vi.fn(), magicLink: vi.fn() },
    sendVerificationEmail,
  },
}));

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import LoginPage from "./page";

describe("LoginPage", () => {
  beforeEach(() => {
    signInEmail.mockReset();
    sendVerificationEmail.mockReset();
    push.mockReset();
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
});
