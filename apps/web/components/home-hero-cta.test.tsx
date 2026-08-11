import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession },
}));

import { HomeHeroCta } from "./home-hero-cta";

describe("HomeHeroCta", () => {
  beforeEach(() => {
    useSession.mockReset();
  });

  it("renders skeleton placeholders while the session is pending, no links yet", () => {
    useSession.mockReturnValue({ data: null, isPending: true });
    render(<HomeHeroCta />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders Get started / Log in links when there is no session", () => {
    useSession.mockReturnValue({ data: null, isPending: false });
    render(<HomeHeroCta />);
    expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/signup");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });

  it("renders a single Go to dashboard link when already signed in", () => {
    useSession.mockReturnValue({ data: { user: { email: "ada@example.com" } }, isPending: false });
    render(<HomeHeroCta />);
    expect(screen.getByRole("link", { name: "Go to dashboard" })).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("link", { name: "Get started" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
  });
});
