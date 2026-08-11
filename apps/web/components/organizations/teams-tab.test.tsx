import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Team } from "@/lib/teams-api";
import type { OrgMember } from "@/lib/org-members-api";

const { listTeams, createTeam, updateTeam, deleteTeam, listTeamMembers } = vi.hoisted(() => ({
  listTeams: vi.fn(),
  createTeam: vi.fn(),
  updateTeam: vi.fn(),
  deleteTeam: vi.fn(),
  listTeamMembers: vi.fn(),
}));
vi.mock("@/lib/teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/teams-api")>("@/lib/teams-api");
  return { ...actual, listTeams, createTeam, updateTeam, deleteTeam, listTeamMembers };
});

const { listOrgMembers } = vi.hoisted(() => ({ listOrgMembers: vi.fn() }));
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

import { TeamsTab } from "./teams-tab";

const teams: Team[] = [{ id: "team-1", orgId: "org-1", name: "Backend", description: "Server-side folks" }];

const orgMembers: OrgMember[] = [{ orgId: "org-1", userId: "u-1", role: "developer" }];

function renderTab() {
  return render(<TeamsTab orgId="org-1" />, { wrapper: createQueryWrapper() });
}

describe("TeamsTab", () => {
  beforeEach(() => {
    listTeams.mockReset();
    createTeam.mockReset();
    updateTeam.mockReset();
    deleteTeam.mockReset();
    listTeamMembers.mockReset();
    listOrgMembers.mockReset();
    useUsersPicker.mockReset();

    listTeams.mockResolvedValue(teams);
    listTeamMembers.mockResolvedValue([]);
    listOrgMembers.mockResolvedValue(orgMembers);
    useUsersPicker.mockReturnValue({
      data: { items: [{ id: "u-1", name: "Ada Lovelace", email: "ada@example.com", handle: "ada" }], page: 1, limit: 100, total: 1 },
    });
  });

  it("lists teams with their description and count", async () => {
    renderTab();
    await screen.findByText("Backend");
    expect(screen.getByText("Server-side folks")).toBeInTheDocument();
    expect(screen.getByText("1 team")).toBeInTheDocument();
  });

  it("shows an empty state when there are no teams", async () => {
    listTeams.mockResolvedValue([]);
    renderTab();
    expect(await screen.findByText(/no teams yet/i)).toBeInTheDocument();
  });

  it("creates a new team", async () => {
    createTeam.mockResolvedValue({ id: "team-2", orgId: "org-1", name: "Design" });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("button", { name: "New team" }));
    await user.type(screen.getByLabelText("Name"), "Design");
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(createTeam).toHaveBeenCalledWith("org-1", { name: "Design", description: undefined }));
  });

  it("edits an existing team", async () => {
    updateTeam.mockResolvedValue({ ...teams[0], name: "Platform" });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("button", { name: "Edit Backend" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Platform");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateTeam).toHaveBeenCalledWith("team-1", { name: "Platform", description: "Server-side folks" }),
    );
  });

  it("deletes a team after confirming", async () => {
    deleteTeam.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("button", { name: "Delete Backend" }));
    expect(await screen.findByText("Delete Backend?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteTeam).toHaveBeenCalledWith("team-1"));
  });

  it("filters teams by name client-side, case-insensitively", async () => {
    listTeams.mockResolvedValue([
      ...teams,
      { id: "team-2", orgId: "org-1", name: "Design", description: "UI/UX folks" },
    ]);
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Backend");
    expect(screen.getByText("Design")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Search teams..."), "back");

    expect(screen.getByText("Backend")).toBeInTheDocument();
    expect(screen.queryByText("Design")).not.toBeInTheDocument();
  });

  it("shows a search-specific empty state when no team matches", async () => {
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Backend");

    await user.type(screen.getByPlaceholderText("Search teams..."), "nonexistent");

    expect(await screen.findByText("No teams match your search.")).toBeInTheDocument();
  });

  it("opens the members dialog for a team", async () => {
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("button", { name: "Manage members of Backend" }));
    expect(await screen.findByText("Backend members")).toBeInTheDocument();
  });
});
