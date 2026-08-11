import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Team, TeamMember } from "@/lib/teams-api";
import type { OrgMember } from "@/lib/org-members-api";

const { listTeamMembers, addTeamMember, removeTeamMember } = vi.hoisted(() => ({
  listTeamMembers: vi.fn(),
  addTeamMember: vi.fn(),
  removeTeamMember: vi.fn(),
}));
vi.mock("@/lib/teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/teams-api")>("@/lib/teams-api");
  return { ...actual, listTeamMembers, addTeamMember, removeTeamMember };
});

const { listOrgMembers } = vi.hoisted(() => ({ listOrgMembers: vi.fn() }));
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

import { TeamMembersDialog } from "./team-members-dialog";

const team: Team = { id: "team-1", orgId: "org-1", name: "Backend" };

const orgMembers: OrgMember[] = [
  { orgId: "org-1", userId: "u-1", role: "developer" },
  { orgId: "org-1", userId: "u-2", role: "lead" },
];

const teamMembers: TeamMember[] = [{ teamId: "team-1", userId: "u-1" }];

const users = [
  { id: "u-1", name: "Ada Lovelace", email: "ada@example.com", handle: "ada" },
  { id: "u-2", name: "Grace Hopper", email: "grace@example.com", handle: "grace" },
];

function renderDialog(props: Partial<{ team: Team | null; onOpenChange: (open: boolean) => void }> = {}) {
  const onOpenChange = props.onOpenChange ?? vi.fn();
  return render(<TeamMembersDialog team={props.team === undefined ? team : props.team} onOpenChange={onOpenChange} />, {
    wrapper: createQueryWrapper(),
  });
}

describe("TeamMembersDialog", () => {
  beforeEach(() => {
    listTeamMembers.mockReset();
    addTeamMember.mockReset();
    removeTeamMember.mockReset();
    listOrgMembers.mockReset();
    useUsersPicker.mockReset();
    listOrgMembers.mockResolvedValue(orgMembers);
    useUsersPicker.mockReturnValue({ data: { items: users, page: 1, limit: 100, total: users.length } });
  });

  it("is closed when no team is given", () => {
    listTeamMembers.mockResolvedValue([]);
    renderDialog({ team: null });
    expect(screen.queryByText("members")).not.toBeInTheDocument();
  });

  it("shows an empty state when the team has no members", async () => {
    listTeamMembers.mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText("No members on this team yet.")).toBeInTheDocument();
  });

  it("lists current members resolved to their name and email", async () => {
    listTeamMembers.mockResolvedValue(teamMembers);
    renderDialog();

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("only offers org members who aren't already on the team", async () => {
    listTeamMembers.mockResolvedValue(teamMembers);
    const user = userEvent.setup();
    renderDialog();

    await screen.findByText("Ada Lovelace");
    await user.click(screen.getByText("Select an org member").closest("button")!);
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /ada lovelace/i })).not.toBeInTheDocument();
  });

  it("adds the selected member", async () => {
    listTeamMembers.mockResolvedValue(teamMembers);
    addTeamMember.mockResolvedValue({ teamId: "team-1", userId: "u-2" });
    const user = userEvent.setup();
    renderDialog();

    await screen.findByText("Ada Lovelace");
    await user.click(screen.getByText("Select an org member").closest("button")!);
    await user.click(screen.getByText("Grace Hopper"));
    await user.click(screen.getByRole("button", { name: "Add team member" }));

    await waitFor(() => expect(addTeamMember).toHaveBeenCalledWith("team-1", { userId: "u-2" }));
  });

  it("removes a member", async () => {
    listTeamMembers.mockResolvedValue(teamMembers);
    removeTeamMember.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderDialog();

    await screen.findByText("Ada Lovelace");
    await user.click(screen.getByRole("button", { name: "Remove Ada Lovelace" }));

    await waitFor(() => expect(removeTeamMember).toHaveBeenCalledWith("team-1", "u-1"));
  });

  it("shows an error message when adding a member fails", async () => {
    const { ApiError } = await import("@/lib/api-client");
    listTeamMembers.mockResolvedValue(teamMembers);
    addTeamMember.mockRejectedValue(new ApiError("Already on this team.", 409));
    const user = userEvent.setup();
    renderDialog();

    await screen.findByText("Ada Lovelace");
    await user.click(screen.getByText("Select an org member").closest("button")!);
    await user.click(screen.getByText("Grace Hopper"));
    await user.click(screen.getByRole("button", { name: "Add team member" }));

    expect(await screen.findByText("Already on this team.")).toBeInTheDocument();
  });

  it("tells the admin when every org member is already on the team", async () => {
    listTeamMembers.mockResolvedValue([{ teamId: "team-1", userId: "u-1" }, { teamId: "team-1", userId: "u-2" }]);
    renderDialog();

    expect(await screen.findByText("Every organization member is already on this team.")).toBeInTheDocument();
  });
});
