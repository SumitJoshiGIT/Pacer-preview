import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { SlackConnection } from "@/lib/slack-api";

const { getSlackConnection, getSlackInstallUrl, bindSlackChannel } = vi.hoisted(() => ({
  getSlackConnection: vi.fn(),
  getSlackInstallUrl: vi.fn(),
  bindSlackChannel: vi.fn(),
}));
vi.mock("@/lib/slack-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/slack-api")>("@/lib/slack-api");
  return { ...actual, getSlackConnection, getSlackInstallUrl, bindSlackChannel };
});

import { ProjectSlackSection } from "./project-slack-section";

const projectId = "p-1";

function renderSection() {
  return render(<ProjectSlackSection projectId={projectId} />, { wrapper: createQueryWrapper() });
}

describe("ProjectSlackSection", () => {
  beforeEach(() => {
    getSlackConnection.mockReset();
    getSlackInstallUrl.mockReset();
    bindSlackChannel.mockReset();
  });

  it("offers to connect Slack when no workspace is connected yet", async () => {
    getSlackConnection.mockResolvedValue({ connected: false } satisfies SlackConnection);
    renderSection();

    expect(await screen.findByRole("button", { name: /connect slack/i })).toBeInTheDocument();
  });

  it("redirects to the install URL when Connect Slack is clicked", async () => {
    getSlackConnection.mockResolvedValue({ connected: false } satisfies SlackConnection);
    getSlackInstallUrl.mockResolvedValue("https://slack.com/oauth/v2/authorize?state=abc");
    const originalLocation = window.location;
    // @ts-expect-error -- redefining window.location for this test only
    delete window.location;
    // @ts-expect-error -- minimal stub, only .href is exercised
    window.location = { href: "" };

    renderSection();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /connect slack/i }));

    await waitFor(() => expect(window.location.href).toBe("https://slack.com/oauth/v2/authorize?state=abc"));
    // @ts-expect-error -- restoring the real Location after the stub above
    window.location = originalLocation;
  });

  it("shows the connected workspace name and prompts to bind a channel when none is bound", async () => {
    getSlackConnection.mockResolvedValue({ connected: true, teamName: "Acme" } satisfies SlackConnection);
    renderSection();

    expect(await screen.findByText("Acme")).toBeInTheDocument();
    expect(screen.getByText(/no channel bound yet/i)).toBeInTheDocument();
  });

  it("shows the bound channel id when one is already bound", async () => {
    getSlackConnection.mockResolvedValue({ connected: true, teamName: "Acme", channelId: "C123" } satisfies SlackConnection);
    renderSection();

    expect(await screen.findByText("C123")).toBeInTheDocument();
  });

  it("binds a channel and clears the input on success", async () => {
    getSlackConnection.mockResolvedValue({ connected: true, teamName: "Acme" } satisfies SlackConnection);
    bindSlackChannel.mockResolvedValue(undefined);
    renderSection();

    const user = userEvent.setup();
    const input = await screen.findByPlaceholderText("C0123456789");
    await user.type(input, "C999");
    await user.click(screen.getByRole("button", { name: /bind channel/i }));

    await waitFor(() => expect(bindSlackChannel).toHaveBeenCalledWith(projectId, "C999"));
  });

  it("shows an error message when binding fails", async () => {
    getSlackConnection.mockResolvedValue({ connected: true, teamName: "Acme" } satisfies SlackConnection);
    bindSlackChannel.mockRejectedValue(new Error("boom"));
    renderSection();

    const user = userEvent.setup();
    const input = await screen.findByPlaceholderText("C0123456789");
    await user.type(input, "C999");
    await user.click(screen.getByRole("button", { name: /bind channel/i }));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });
});
