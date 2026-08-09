import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { signUpEmail } = vi.hoisted(() => ({ signUpEmail: vi.fn() }));
vi.mock("../../lib/auth-client", () => ({
  authClient: {
    signUp: { email: signUpEmail },
    signIn: { social: vi.fn(), magicLink: vi.fn() },
  },
}));

import SignupPage from "./page";

describe("SignupPage", () => {
  beforeEach(() => {
    signUpEmail.mockReset();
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
});
