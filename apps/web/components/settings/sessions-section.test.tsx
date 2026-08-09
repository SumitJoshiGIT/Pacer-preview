import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { useSession, listSessions, revokeSession, revokeOtherSessions } = vi.hoisted(() => ({
  useSession: vi.fn(),
  listSessions: vi.fn(),
  revokeSession: vi.fn(),
  revokeOtherSessions: vi.fn(),
}));
vi.mock("../../lib/auth-client", () => ({
  authClient: { useSession, listSessions, revokeSession, revokeOtherSessions },
}));

import { SessionsSection } from "./sessions-section";

const currentSession = { session: { token: "tok-current" } };

describe("SessionsSection", () => {
  beforeEach(() => {
    useSession.mockReturnValue({ data: currentSession });
    listSessions.mockReset();
    revokeSession.mockReset();
    revokeOtherSessions.mockReset();
  });

  it("renders nothing until sessions have loaded", () => {
    listSessions.mockReturnValue(new Promise(() => {}));
    const { container } = render(<SessionsSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("labels the current session and describes each device from its user agent", async () => {
    listSessions.mockResolvedValue({
      data: [
        { token: "tok-current", userAgent: "Mozilla/5.0 (Windows NT 10.0)", ipAddress: "1.2.3.4", createdAt: new Date("2026-01-01") },
        { token: "tok-other", userAgent: "Mozilla/5.0 (iPhone)", ipAddress: "5.6.7.8", createdAt: new Date("2026-01-02") },
      ],
    });
    render(<SessionsSection />);

    expect(await screen.findByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Windows")).toBeInTheDocument();
    expect(screen.getByText("iOS")).toBeInTheDocument();
  });

  it("does not show a revoke button for the current session, only for others", async () => {
    listSessions.mockResolvedValue({
      data: [
        { token: "tok-current", userAgent: "Windows", createdAt: new Date() },
        { token: "tok-other", userAgent: "Windows", createdAt: new Date() },
      ],
    });
    render(<SessionsSection />);
    await screen.findByText("Current");
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(1);
  });

  it("revokes a specific session and refetches the list", async () => {
    listSessions
      .mockResolvedValueOnce({ data: [{ token: "tok-current", createdAt: new Date() }, { token: "tok-other", createdAt: new Date() }] })
      .mockResolvedValueOnce({ data: [{ token: "tok-current", createdAt: new Date() }] });
    revokeSession.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<SessionsSection />);

    await screen.findByRole("button", { name: "Revoke" });
    await user.click(screen.getByRole("button", { name: "Revoke" }));

    await waitFor(() => expect(revokeSession).toHaveBeenCalledWith({ token: "tok-other" }));
    expect(listSessions).toHaveBeenCalledTimes(2);
  });

  it("offers to sign out of all other devices only when other sessions exist", async () => {
    listSessions.mockResolvedValue({ data: [{ token: "tok-current", createdAt: new Date() }] });
    render(<SessionsSection />);
    await screen.findByText("Current");
    expect(screen.queryByRole("button", { name: /sign out of all other devices/i })).not.toBeInTheDocument();
  });

  it("revokes all other sessions", async () => {
    listSessions.mockResolvedValue({
      data: [{ token: "tok-current", createdAt: new Date() }, { token: "tok-other", createdAt: new Date() }],
    });
    revokeOtherSessions.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<SessionsSection />);

    await user.click(await screen.findByRole("button", { name: /sign out of all other devices/i }));
    expect(revokeOtherSessions).toHaveBeenCalled();
  });
});
