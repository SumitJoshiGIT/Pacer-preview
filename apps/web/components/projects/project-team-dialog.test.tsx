import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { ProjectMember } from "@/lib/project-members-api";
import type { Team } from "@/lib/teams-api";
import type { ProjectTeam } from "@/lib/project-teams-api";
import type { User } from "@/lib/users-api";

const { listProjectMembers, updateProjectMemberRole, removeProjectMember } = vi.hoisted(() => ({
  listProjectMembers: vi.fn(),
  updateProjectMemberRole: vi.fn(),
  removeProjectMember: vi.fn(),
}));
vi.mock("@/lib/project-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-members-api")>("@/lib/project-members-api");
  return { ...actual, listProjectMembers, updateProjectMemberRole, removeProjectMember };
});

const { createProjectInvitation } = vi.hoisted(() => ({ createProjectInvitation: vi.fn() }));
vi.mock("@/lib/invitations-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/invitations-api")>("@/lib/invitations-api");
  return { ...actual, createProjectInvitation };
});

const { listTeams } = vi.hoisted(() => ({ listTeams: vi.fn() }));
vi.mock("@/lib/teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/teams-api")>("@/lib/teams-api");
  return { ...actual, listTeams };
});

const { listProjectTeams, grantProjectTeam, updateProjectTeamGrant, revokeProjectTeam } = vi.hoisted(() => ({
  listProjectTeams: vi.fn(),
  grantProjectTeam: vi.fn(),
  updateProjectTeamGrant: vi.fn(),
  revokeProjectTeam: vi.fn(),
}));
vi.mock("@/lib/project-teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-teams-api")>("@/lib/project-teams-api");
  return { ...actual, listProjectTeams, grantProjectTeam, updateProjectTeamGrant, revokeProjectTeam };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

// UserSearchCombobox's own debounced-search behavior is covered by its own
// tests — stub it here to a simple trigger so this file stays focused on
// ProjectTeamDialog's orchestration (what happens once a user IS picked).
const graceHopper: User = { id: "u-2", name: "Grace Hopper", email: "grace@example.com", handle: "grace" };
vi.mock("@/components/user-search-combobox", () => ({
  UserSearchCombobox: ({ onSelect }: { onSelect: (user: User) => void }) => (
    <button type="button" onClick={() => onSelect(graceHopper)}>
      Pick Grace Hopper
    </button>
  ),
}));

import { ProjectTeamDialog } from "./project-team-dialog";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };
const users = [
  { id: "u-1", name: "Ada Lovelace", email: "ada@example.com", handle: "ada" },
  graceHopper,
];
const projectMembers: ProjectMember[] = [{ projectId: "p-1", userId: "u-1", role: "Maintainer" }];
const teams: Team[] = [{ id: "t-1", orgId: "org-1", name: "Backend" }];
const grants: ProjectTeam[] = [{ projectId: "p-1", teamId: "t-1", role: "Contributor" }];

function renderDialog() {
  return render(<ProjectTeamDialog project={project} onOpenChange={vi.fn()} />, { wrapper: createQueryWrapper() });
}

describe("ProjectTeamDialog", () => {
  beforeEach(() => {
    listProjectMembers.mockReset();
    updateProjectMemberRole.mockReset();
    removeProjectMember.mockReset();
    createProjectInvitation.mockReset();
    listTeams.mockReset();
    listProjectTeams.mockReset();
    grantProjectTeam.mockReset();
    updateProjectTeamGrant.mockReset();
    revokeProjectTeam.mockReset();
    useUsersPicker.mockReturnValue({ data: { items: users, page: 1, limit: 100, total: 2 }, isLoading: false });
    listTeams.mockResolvedValue(teams);
    listProjectTeams.mockResolvedValue([]);
  });

  describe("Members tab", () => {
    it("lists current direct members resolved to names/emails", async () => {
      listProjectMembers.mockResolvedValue(projectMembers);
      renderDialog();

      expect(screen.getByText("Access — API")).toBeInTheDocument();
      expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
      expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    });

    it("invites a picked user with a free-text role — not restricted to org members", async () => {
      listProjectMembers.mockResolvedValue([]);
      createProjectInvitation.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/no direct members yet/i);

      await user.click(screen.getByText("Pick Grace Hopper"));
      await user.type(screen.getByPlaceholderText("Role"), "Reviewer");
      await user.click(screen.getByRole("button", { name: /invite to project/i }));

      await waitFor(() =>
        expect(createProjectInvitation).toHaveBeenCalledWith("p-1", { userId: "u-2", role: "Reviewer" }),
      );
    });

    it("removes a direct member", async () => {
      listProjectMembers.mockResolvedValue(projectMembers);
      removeProjectMember.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText("Ada Lovelace");

      await user.click(screen.getByRole("button", { name: /remove ada lovelace/i }));
      await waitFor(() => expect(removeProjectMember).toHaveBeenCalledWith("p-1", "u-1"));
    });
  });

  describe("Teams tab", () => {
    it("lists teams already granted access to the project", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue(grants);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/no direct members yet/i);

      await user.click(screen.getByRole("tab", { name: "Teams" }));
      expect(await screen.findByText("Backend")).toBeInTheDocument();
    });

    it("only offers teams not already granted access", async () => {
      listProjectMembers.mockResolvedValue([]);
      listTeams.mockResolvedValue([...teams, { id: "t-2", orgId: "org-1", name: "Design" }]);
      listProjectTeams.mockResolvedValue(grants); // t-1 already granted
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/no direct members yet/i);
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      await screen.findByText("Backend");

      await user.click(screen.getByText("Select a team").closest("button")!);
      expect(screen.queryByRole("option", { name: "Backend" })).not.toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Design" })).toBeInTheDocument();
    });

    it("grants a team access with a free-text role", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue([]);
      grantProjectTeam.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/no direct members yet/i);
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      await screen.findByText(/no teams have access/i);

      await user.click(screen.getByText("Select a team").closest("button")!);
      await user.click(screen.getByRole("option", { name: "Backend" }));
      await user.type(screen.getByPlaceholderText("Role"), "Contributor");
      await user.click(screen.getByRole("button", { name: /grant team access/i }));

      await waitFor(() =>
        expect(grantProjectTeam).toHaveBeenCalledWith("p-1", { teamId: "t-1", role: "Contributor" }),
      );
    });

    it("revokes a team's access", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue(grants);
      revokeProjectTeam.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/no direct members yet/i);
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      await screen.findByText("Backend");

      await user.click(screen.getByRole("button", { name: /revoke backend/i }));
      await waitFor(() => expect(revokeProjectTeam).toHaveBeenCalledWith("p-1", "t-1"));
    });
  });
});
