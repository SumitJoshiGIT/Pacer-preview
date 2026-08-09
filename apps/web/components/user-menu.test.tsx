import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { useSession, signOut } = vi.hoisted(() => ({
  useSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("../lib/auth-client", () => ({
  authClient: { useSession, signOut },
}));

const { clearCachedToken } = vi.hoisted(() => ({ clearCachedToken: vi.fn() }));
vi.mock("../lib/api-client", () => ({ clearCachedToken }));

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

import { UserMenu } from "./user-menu";

describe("UserMenu", () => {
  beforeEach(() => {
    useSession.mockReset();
    signOut.mockReset();
    clearCachedToken.mockReset();
    push.mockReset();
    refresh.mockReset();
  });

  it("renders nothing while the session is pending", () => {
    useSession.mockReturnValue({ data: null, isPending: true });
    const { container } = render(<UserMenu />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders log in / sign up links when there is no session", () => {
    useSession.mockReturnValue({ data: null, isPending: false });
    render(<UserMenu />);
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
  });

  it("renders the avatar initial from the session email when signed in", () => {
    useSession.mockReturnValue({ data: { user: { email: "ada@example.com" } }, isPending: false });
    render(<UserMenu />);
    expect(screen.getByText("A")).toBeInTheDocument();
  });

  it("signs out, clears the cached token, and redirects home on sign out", async () => {
    useSession.mockReturnValue({ data: { user: { email: "ada@example.com" } }, isPending: false });
    signOut.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<UserMenu />);

    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByText("Sign out"));

    expect(signOut).toHaveBeenCalled();
    expect(clearCachedToken).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/");
    expect(refresh).toHaveBeenCalled();
  });
});
