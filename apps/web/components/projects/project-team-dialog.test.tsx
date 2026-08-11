import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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

const { getMyProjectPermissions } = vi.hoisted(() => ({ getMyProjectPermissions: vi.fn() }));
vi.mock("@/lib/projects-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/projects-api")>("@/lib/projects-api");
  return { ...actual, getMyProjectPermissions };
});

const ALL_PROJECT_PERMISSIONS = [
  "project:manage",
  "project:members:read",
  "project:members:manage",
  "project:teams:read",
  "project:teams:manage",
  "project:invitations:revoke",
];

const { createProjectInvitation, listProjectInvitations, revokeProjectInvitation } = vi.hoisted(() => ({
  createProjectInvitation: vi.fn(),
  listProjectInvitations: vi.fn(),
  revokeProjectInvitation: vi.fn(),
}));
vi.mock("@/lib/invitations-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/invitations-api")>("@/lib/invitations-api");
  return { ...actual, createProjectInvitation, listProjectInvitations, revokeProjectInvitation };
});

const { listTeams } = vi.hoisted(() => ({ listTeams: vi.fn() }));
vi.mock("@/lib/teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/teams-api")>("@/lib/teams-api");
  return { ...actual, listTeams };
});

const { listProjectTeams, listProjectTeamGrantedMembers, grantProjectTeam, updateProjectTeamGrant, revokeProjectTeam } =
  vi.hoisted(() => ({
    listProjectTeams: vi.fn(),
    listProjectTeamGrantedMembers: vi.fn(),
    grantProjectTeam: vi.fn(),
    updateProjectTeamGrant: vi.fn(),
    revokeProjectTeam: vi.fn(),
  }));
vi.mock("@/lib/project-teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-teams-api")>("@/lib/project-teams-api");
  return {
    ...actual,
    listProjectTeams,
    listProjectTeamGrantedMembers,
    grantProjectTeam,
    updateProjectTeamGrant,
    revokeProjectTeam,
  };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

const { listRoles } = vi.hoisted(() => ({ listRoles: vi.fn() }));
vi.mock("@/lib/roles-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/roles-api")>("@/lib/roles-api");
  return { ...actual, listRoles };
});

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
    listProjectInvitations.mockReset();
    listProjectInvitations.mockResolvedValue([]);
    revokeProjectInvitation.mockReset();
    listTeams.mockReset();
    listProjectTeams.mockReset();
    listProjectTeamGrantedMembers.mockReset();
    listProjectTeamGrantedMembers.mockResolvedValue([]);
    grantProjectTeam.mockReset();
    updateProjectTeamGrant.mockReset();
    revokeProjectTeam.mockReset();
    listRoles.mockReset();
    listRoles.mockResolvedValue([]);
    useUsersPicker.mockReturnValue({ data: { items: users, page: 1, limit: 100, total: 2 }, isLoading: false });
    listTeams.mockResolvedValue(teams);
    listProjectTeams.mockResolvedValue([]);
    getMyProjectPermissions.mockReset();
    getMyProjectPermissions.mockResolvedValue(ALL_PROJECT_PERMISSIONS);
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
      await screen.findByText(/members yet — invite someone or grant a team access/i);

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

    it("assigns a project-scope permission role to an accepted member, alongside their free-text role", async () => {
      listProjectMembers.mockResolvedValue(projectMembers);
      listRoles.mockResolvedValue([
        { id: "role-reviewer", orgId: "org-1", scope: "project", name: "Reviewer role", isSystem: false },
      ]);
      updateProjectMemberRole.mockResolvedValue({ ...projectMembers[0], roleId: "role-reviewer" });
      const user = userEvent.setup();
      renderDialog();
      const row = await screen.findByText("Ada Lovelace").then((el) => el.closest("li")!);

      // index 1: the free-text role Input also has an implicit combobox role
      // (it has a list= attribute pointing at a datalist) — the permission-role
      // Select is the second combobox in DOM order.
      await user.click(within(row).getAllByRole("combobox")[1]);
      await user.click(await screen.findByRole("option", { name: "Reviewer role" }));
      await user.click(within(row).getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(updateProjectMemberRole).toHaveBeenCalledWith("p-1", "u-1", {
          role: "Maintainer", // free-text role left as-is
          roleId: "role-reviewer",
        }),
      );
    });

    it("shows a person with a stale pending invite AND real access via a team grant — never just 'Invited'", async () => {
      // Regression test for the exact reported bug: someone (e.g. Sumit) has
      // an older individual invitation still pending, but separately
      // already has effective access because their team was granted access
      // to the project. The panel must show both, not just the invite.
      listProjectMembers.mockResolvedValue([]);
      listProjectInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "pending",
        },
      ]);
      listProjectTeamGrantedMembers.mockResolvedValue([
        { userId: "u-2", teamId: "t-1", teamName: "Sumit's Team", role: "Developer" },
      ]);
      renderDialog();

      const row = await screen.findByText("Grace Hopper").then((el) => el.closest("li")!);
      expect(row).toHaveTextContent("Invited");
      expect(row).toHaveTextContent("Sumit's Team");
      expect(row).toHaveTextContent("Developer");
    });

    it("shows a person with team-derived access only — no direct record at all", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeamGrantedMembers.mockResolvedValue([
        { userId: "u-2", teamId: "t-1", teamName: "Sumit's Team", role: "Developer" },
      ]);
      renderDialog();

      const row = await screen.findByText("Grace Hopper").then((el) => el.closest("li")!);
      expect(row).toHaveTextContent("Sumit's Team");
      // No accepted/invited/expired chip — there's no direct record.
      expect(row).not.toHaveTextContent("Accepted");
      expect(row).not.toHaveTextContent("Invited");
      expect(row).not.toHaveTextContent("Expired");
    });

    it("shows accepted members plus pending/expired invitations with a status chip each", async () => {
      listProjectMembers.mockResolvedValue(projectMembers); // u-1 accepted
      listProjectInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "pending",
        },
      ]);
      renderDialog();

      await screen.findByText("Ada Lovelace");
      expect(screen.getByText("Grace Hopper").closest("li")).toHaveTextContent("Invited");
      expect(screen.getByText("Ada Lovelace").closest("li")).toHaveTextContent("Accepted");
      // Not editable/removable like an accepted member.
      expect(screen.getByText("Grace Hopper").closest("li")!.querySelector("input")).not.toBeInTheDocument();
    });

    it("revokes a pending invitation but not an expired one (no Revoke button on expired rows)", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "expired",
        },
      ]);
      renderDialog();
      await screen.findByText("Grace Hopper");
      expect(
        within(screen.getByText("Grace Hopper").closest("li")!).queryByRole("button", { name: /revoke/i }),
      ).not.toBeInTheDocument();
    });

    it("revokes a pending invitation via its Revoke button", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "pending",
        },
      ]);
      revokeProjectInvitation.mockResolvedValue({ id: "inv-1", status: "revoked" });
      const user = userEvent.setup();
      renderDialog();
      const row = await screen.findByText("Grace Hopper").then((el) => el.closest("li")!);

      await user.click(within(row).getByRole("button", { name: /revoke/i }));
      await waitFor(() => expect(revokeProjectInvitation).toHaveBeenCalledWith("p-1", "inv-1"));
    });

    it("collapses a person's invitation history to their single latest status", async () => {
      listProjectMembers.mockResolvedValue([]);
      // findByProject orders newest-first — an older expired invite plus a
      // newer pending re-invite to the same person should render as one
      // "Invited" row, not two.
      listProjectInvitations.mockResolvedValue([
        {
          id: "inv-2",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "pending",
        },
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "expired",
        },
      ]);
      renderDialog();

      await screen.findByText("Grace Hopper");
      expect(screen.getAllByText("Grace Hopper")).toHaveLength(1);
      expect(screen.getByText("Grace Hopper").closest("li")).toHaveTextContent("Invited");
    });

    it("shows a newly invited person in the list once the invite is sent, without a manual refresh", async () => {
      listProjectMembers.mockResolvedValue([]);
      createProjectInvitation.mockResolvedValue({
        id: "inv-1",
        scope: "project",
        orgId: "org-1",
        projectId: "p-1",
        invitedUserId: "u-2",
        invitedByUserId: "u-1",
        role: "Reviewer",
        status: "pending",
      });
      // First call (initial render) sees no invitations; the invite
      // mutation's onSuccess must invalidate invitationKeys.byProject for
      // this second call to ever run — that's the exact regression this
      // covers.
      listProjectInvitations.mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "pending",
        },
      ]);

      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/members yet — invite someone or grant a team access/i);

      await user.click(screen.getByText("Pick Grace Hopper"));
      await user.type(screen.getByPlaceholderText("Role"), "Reviewer");
      await user.click(screen.getByRole("button", { name: /invite to project/i }));

      await waitFor(() => expect(createProjectInvitation).toHaveBeenCalled());
      expect(await screen.findByText("Grace Hopper").then((el) => el.closest("li"))).toHaveTextContent("Invited");
    });
  });

  describe("Teams tab", () => {
    it("lists teams already granted access to the project", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue(grants);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/members yet — invite someone or grant a team access/i);

      await user.click(screen.getByRole("tab", { name: "Teams" }));
      expect(await screen.findByText("Backend")).toBeInTheDocument();
    });

    it("only offers teams not already granted access", async () => {
      listProjectMembers.mockResolvedValue([]);
      listTeams.mockResolvedValue([...teams, { id: "t-2", orgId: "org-1", name: "Design" }]);
      listProjectTeams.mockResolvedValue(grants); // t-1 already granted
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/members yet — invite someone or grant a team access/i);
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
      await screen.findByText(/members yet — invite someone or grant a team access/i);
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

    it("assigns a project-scope permission role to an existing team grant", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue(grants);
      listRoles.mockResolvedValue([
        { id: "role-reviewer", orgId: "org-1", scope: "project", name: "Reviewer role", isSystem: false },
      ]);
      updateProjectTeamGrant.mockResolvedValue({ ...grants[0], roleId: "role-reviewer" });
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/members yet — invite someone or grant a team access/i);
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      const row = await screen.findByText("Backend").then((el) => el.closest("li")!);

      // index 1: the free-text role Input also has an implicit combobox role
      // (it has a list= attribute pointing at a datalist) — the permission-role
      // Select is the second combobox in DOM order.
      await user.click(within(row).getAllByRole("combobox")[1]);
      await user.click(await screen.findByRole("option", { name: "Reviewer role" }));
      await user.click(within(row).getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(updateProjectTeamGrant).toHaveBeenCalledWith("p-1", "t-1", {
          role: "Contributor", // free-text role left as-is
          roleId: "role-reviewer",
        }),
      );
    });

    it("revokes a team's access", async () => {
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue(grants);
      revokeProjectTeam.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/members yet — invite someone or grant a team access/i);
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      await screen.findByText("Backend");

      await user.click(screen.getByRole("button", { name: /revoke backend/i }));
      await waitFor(() => expect(revokeProjectTeam).toHaveBeenCalledWith("p-1", "t-1"));
    });
  });

  describe("permission gating", () => {
    it("hides the invite form and per-row edit/remove controls without project:members:manage", async () => {
      getMyProjectPermissions.mockResolvedValue(["project:members:read"]);
      listProjectMembers.mockResolvedValue(projectMembers);
      renderDialog();
      const row = await screen.findByText("Ada Lovelace").then((el) => el.closest("li")!);

      expect(within(row).queryByRole("button", { name: /remove/i })).not.toBeInTheDocument();
      expect(within(row).queryAllByRole("combobox")).toHaveLength(0);
      expect(row).toHaveTextContent("Maintainer");
      expect(screen.queryByText("Pick Grace Hopper")).not.toBeInTheDocument();
    });

    it("hides the revoke-invitation button without project:invitations:revoke, even with project:members:manage", async () => {
      getMyProjectPermissions.mockResolvedValue(["project:members:manage"]);
      listProjectMembers.mockResolvedValue([]);
      listProjectInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "project",
          orgId: "org-1",
          projectId: "p-1",
          invitedUserId: "u-2",
          invitedByUserId: "u-1",
          role: "Reviewer",
          status: "pending",
        },
      ]);
      renderDialog();
      const row = await screen.findByText("Grace Hopper").then((el) => el.closest("li")!);

      expect(within(row).queryByRole("button", { name: /revoke/i })).not.toBeInTheDocument();
      // The invite form itself is still shown — that's gated separately, on
      // project:members:manage, which this scenario does have.
      expect(screen.getByText("Pick Grace Hopper")).toBeInTheDocument();
    });

    it("hides the grant-team form and per-row edit/revoke controls without project:teams:manage", async () => {
      getMyProjectPermissions.mockResolvedValue(["project:teams:read"]);
      listProjectMembers.mockResolvedValue([]);
      listProjectTeams.mockResolvedValue(grants);
      const user = userEvent.setup();
      renderDialog();
      await screen.findByText(/members yet — invite someone or grant a team access/i);
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      const row = await screen.findByText("Backend").then((el) => el.closest("li")!);

      expect(within(row).queryByRole("button", { name: /revoke/i })).not.toBeInTheDocument();
      expect(within(row).queryAllByRole("combobox")).toHaveLength(0);
      expect(row).toHaveTextContent("Contributor");
      expect(screen.queryByText("Select a team")).not.toBeInTheDocument();
    });
  });
});
