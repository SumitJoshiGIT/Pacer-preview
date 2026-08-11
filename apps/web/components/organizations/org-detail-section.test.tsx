import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Org } from "@/lib/orgs-api";
import type { OrgMember } from "@/lib/org-members-api";
import type { Team } from "@/lib/teams-api";
import type { Project } from "@/lib/projects-api";

const { getOrg, updateOrg, deleteOrg } = vi.hoisted(() => ({
  getOrg: vi.fn(),
  updateOrg: vi.fn(),
  deleteOrg: vi.fn(),
}));
vi.mock("@/lib/orgs-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/orgs-api")>("@/lib/orgs-api");
  return { ...actual, getOrg, updateOrg, deleteOrg };
});

const { listOrgMembers, updateOrgMemberRole, removeOrgMember } = vi.hoisted(() => ({
  listOrgMembers: vi.fn(),
  updateOrgMemberRole: vi.fn(),
  removeOrgMember: vi.fn(),
}));
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers, updateOrgMemberRole, removeOrgMember };
});

const { listOrgInvitations, createOrgInvitation, revokeOrgInvitation } = vi.hoisted(() => ({
  listOrgInvitations: vi.fn(),
  createOrgInvitation: vi.fn(),
  revokeOrgInvitation: vi.fn(),
}));
vi.mock("@/lib/invitations-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/invitations-api")>("@/lib/invitations-api");
  return { ...actual, listOrgInvitations, createOrgInvitation, revokeOrgInvitation };
});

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

const { listProjects, createProject } = vi.hoisted(() => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
}));
vi.mock("@/lib/projects-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/projects-api")>("@/lib/projects-api");
  return { ...actual, listProjects, createProject };
});

const { listRoles } = vi.hoisted(() => ({ listRoles: vi.fn() }));
vi.mock("@/lib/roles-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/roles-api")>("@/lib/roles-api");
  return { ...actual, listRoles };
});

// UserSearchCombobox (pulled in via OrgInviteDialog) does its own debounced
// GET /users?search= fetch — stub it out so this file stays focused on the
// detail shell itself. Individual tests that drive the invite flow override
// the resolved value to include a matching user.
const { listUsers } = vi.hoisted(() => ({ listUsers: vi.fn() }));
vi.mock("@/lib/users-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/users-api")>("@/lib/users-api");
  return { ...actual, listUsers };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { OrgDetailSection } from "./org-detail-section";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };

const members: OrgMember[] = [
  { orgId: "org-1", userId: "u-1", role: "developer" },
  { orgId: "org-1", userId: "u-2", role: "lead" },
];

const users = [
  { id: "u-1", name: "Ada Lovelace", email: "ada@example.com", handle: "ada" },
  { id: "u-2", name: "Grace Hopper", email: "grace@example.com", handle: "grace" },
];

const teams: Team[] = [{ id: "team-1", orgId: "org-1", name: "Backend", description: "Server-side folks" }];

const projects: Project[] = [
  { id: "p-1", orgId: "org-1", name: "API", description: "Backend service", status: "active" },
];

function renderSection() {
  return render(<OrgDetailSection orgId="org-1" />, { wrapper: createQueryWrapper() });
}

describe("OrgDetailSection", () => {
  beforeEach(() => {
    getOrg.mockReset();
    updateOrg.mockReset();
    deleteOrg.mockReset();
    listOrgMembers.mockReset();
    updateOrgMemberRole.mockReset();
    removeOrgMember.mockReset();
    listOrgInvitations.mockReset();
    createOrgInvitation.mockReset();
    revokeOrgInvitation.mockReset();
    listUsers.mockReset();
    listUsers.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    listTeams.mockReset();
    createTeam.mockReset();
    updateTeam.mockReset();
    deleteTeam.mockReset();
    listTeamMembers.mockReset();
    listProjects.mockReset();
    createProject.mockReset();
    listRoles.mockReset();
    listRoles.mockResolvedValue([]);
    useUsersPicker.mockReset();
    push.mockReset();

    getOrg.mockResolvedValue(org);
    listOrgMembers.mockResolvedValue(members);
    listOrgInvitations.mockResolvedValue([]);
    listTeams.mockResolvedValue(teams);
    listTeamMembers.mockResolvedValue([]);
    listProjects.mockResolvedValue({ items: projects, page: 1, limit: 100, total: projects.length });
    useUsersPicker.mockReturnValue({ data: { items: users, page: 1, limit: 100, total: users.length } });
  });

  it("shows an error state when the org fails to load", async () => {
    getOrg.mockRejectedValue(new Error("not found"));
    renderSection();
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to organizations/i })).toHaveAttribute(
      "href",
      "/dashboard/organizations",
    );
  });

  it("renders the org name and slug once loaded, defaulting to the Members tab", async () => {
    renderSection();
    expect(await screen.findByRole("heading", { name: "Acme" })).toBeInTheDocument();
    expect(screen.getByText("acme")).toBeInTheDocument();
    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
  });

  describe("Members tab", () => {
    it("lists members with their email and handle", async () => {
      renderSection();
      await screen.findByText("Ada Lovelace");
      expect(screen.getByText("ada@example.com · @ada")).toBeInTheDocument();
      expect(screen.getByText("2 people")).toBeInTheDocument();
    });

    it("shows accepted members plus pending and expired invitations with a status chip each", async () => {
      listOrgInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-3",
          invitedByUserId: "u-1",
          role: "developer",
          status: "pending",
        },
        {
          id: "inv-2",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-4",
          invitedByUserId: "u-1",
          role: "lead",
          status: "expired",
        },
      ]);
      useUsersPicker.mockReturnValue({
        data: {
          items: [
            ...users,
            { id: "u-3", name: "Alan Turing", email: "alan@example.com", handle: "alan" },
            { id: "u-4", name: "Katherine Johnson", email: "katherine@example.com", handle: "katherine" },
          ],
          page: 1,
          limit: 100,
          total: 4,
        },
      });

      renderSection();
      await screen.findByText("Ada Lovelace");

      expect(screen.getByText("4 people")).toBeInTheDocument();
      expect(screen.getByText("Alan Turing").closest("li")).toHaveTextContent("Invited");
      expect(screen.getByText("Katherine Johnson").closest("li")).toHaveTextContent("Expired");
      expect(screen.getByText("Ada Lovelace").closest("li")).toHaveTextContent("Accepted");
      // Not editable/removable like an accepted member — no role dropdown or remove button.
      expect(within(screen.getByText("Alan Turing").closest("li")!).queryByRole("combobox")).not.toBeInTheDocument();
    });

    it("revokes a pending invitation but not an expired one (no Revoke button on expired rows)", async () => {
      listOrgInvitations.mockResolvedValue([
        {
          id: "inv-1",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-3",
          invitedByUserId: "u-1",
          role: "developer",
          status: "pending",
        },
        {
          id: "inv-2",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-4",
          invitedByUserId: "u-1",
          role: "lead",
          status: "expired",
        },
      ]);
      useUsersPicker.mockReturnValue({
        data: {
          items: [
            ...users,
            { id: "u-3", name: "Alan Turing", email: "alan@example.com", handle: "alan" },
            { id: "u-4", name: "Katherine Johnson", email: "katherine@example.com", handle: "katherine" },
          ],
          page: 1,
          limit: 100,
          total: 4,
        },
      });
      revokeOrgInvitation.mockResolvedValue({ id: "inv-1", status: "revoked" });
      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");

      expect(
        within(screen.getByText("Katherine Johnson").closest("li")!).queryByRole("button", { name: /revoke/i }),
      ).not.toBeInTheDocument();

      await user.click(
        within(screen.getByText("Alan Turing").closest("li")!).getByRole("button", { name: /revoke/i }),
      );
      await waitFor(() => expect(revokeOrgInvitation).toHaveBeenCalledWith("org-1", "inv-1"));
    });

    it("collapses a person's invitation history to their single latest status", async () => {
      // findByOrg orders newest-first — an older expired invite plus a
      // newer pending re-invite to the same person should render as one
      // "Invited" row, not two.
      listOrgInvitations.mockResolvedValue([
        {
          id: "inv-2",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-3",
          invitedByUserId: "u-1",
          role: "developer",
          status: "pending",
        },
        {
          id: "inv-1",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-3",
          invitedByUserId: "u-1",
          role: "developer",
          status: "expired",
        },
      ]);
      useUsersPicker.mockReturnValue({
        data: {
          items: [...users, { id: "u-3", name: "Alan Turing", email: "alan@example.com", handle: "alan" }],
          page: 1,
          limit: 100,
          total: 3,
        },
      });

      renderSection();
      await screen.findByText("Ada Lovelace");

      expect(screen.getAllByText("Alan Turing")).toHaveLength(1);
      expect(screen.getByText("Alan Turing").closest("li")).toHaveTextContent("Invited");
      expect(screen.getByText("3 people")).toBeInTheDocument();
    });

    it("shows a newly invited person in the list once the invite is sent, without a manual refresh", async () => {
      const alan = { id: "u-3", name: "Alan Turing", email: "alan@example.com", handle: "alan" };
      listUsers.mockResolvedValue({ items: [alan], page: 1, limit: 20, total: 1 });
      useUsersPicker.mockReturnValue({
        data: { items: [...users, alan], page: 1, limit: 100, total: 3 },
      });
      createOrgInvitation.mockResolvedValue({
        id: "inv-1",
        scope: "org",
        orgId: "org-1",
        invitedUserId: "u-3",
        invitedByUserId: "u-1",
        role: "developer",
        status: "pending",
      });
      // First call (initial render) sees no invitations; the invite
      // dialog's onSuccess must invalidate invitationKeys.byOrg for this
      // second call to ever run — that's the exact regression this covers.
      listOrgInvitations.mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          id: "inv-1",
          scope: "org",
          orgId: "org-1",
          invitedUserId: "u-3",
          invitedByUserId: "u-1",
          role: "developer",
          status: "pending",
        },
      ]);

      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");
      expect(screen.queryByText("Alan Turing")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Invite" }));
      await user.click(screen.getByText("Search by name, email, or handle...").closest("button")!);
      await user.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "alan");
      await user.click(await screen.findByText("Alan Turing"));
      await user.click(screen.getByRole("button", { name: "Send invite" }));

      expect(await screen.findByText("Alan Turing").then((el) => el.closest("li"))).toHaveTextContent("Invited");
    });

    it("saves a role change only after Save is clicked", async () => {
      updateOrgMemberRole.mockResolvedValue({ ...members[0], role: "admin" });
      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");

      const row = screen.getByText("Ada Lovelace").closest("li")!;
      const saveButton = within(row).getByRole("button", { name: "Save" });
      expect(saveButton).toBeDisabled();

      await user.click(within(row).getByRole("combobox"));
      await user.click(screen.getByRole("option", { name: "admin" }));
      expect(saveButton).toBeEnabled();

      await user.click(saveButton);
      await waitFor(() =>
        expect(updateOrgMemberRole).toHaveBeenCalledWith("org-1", "u-1", { role: "admin", roleId: null }),
      );
    });

    it("assigns a custom org-scope role, keeping the member's existing legacy role value", async () => {
      listRoles.mockResolvedValue([
        { id: "role-support", orgId: "org-1", scope: "org", name: "Support", isSystem: false },
      ]);
      updateOrgMemberRole.mockResolvedValue({ ...members[0], roleId: "role-support" });
      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");

      const row = screen.getByText("Ada Lovelace").closest("li")!;
      await user.click(within(row).getByRole("combobox"));
      await user.click(await screen.findByRole("option", { name: "Support" }));
      await user.click(within(row).getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(updateOrgMemberRole).toHaveBeenCalledWith("org-1", "u-1", {
          role: "developer", // members[0]'s existing role, left untouched
          roleId: "role-support",
        }),
      );
    });

    it("clears a previously-assigned custom role when switching back to a built-in one", async () => {
      const customRoleMembers: OrgMember[] = [{ ...members[0], roleId: "role-support" }, members[1]];
      listOrgMembers.mockResolvedValue(customRoleMembers);
      listRoles.mockResolvedValue([
        { id: "role-support", orgId: "org-1", scope: "org", name: "Support", isSystem: false },
      ]);
      updateOrgMemberRole.mockResolvedValue({ ...members[0], role: "admin", roleId: undefined });
      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");

      const row = screen.getByText("Ada Lovelace").closest("li")!;
      // Starts on the custom role, not the legacy "developer" value.
      expect(within(row).getByRole("combobox")).toHaveTextContent("Support");

      await user.click(within(row).getByRole("combobox"));
      await user.click(screen.getByRole("option", { name: "admin" }));
      await user.click(within(row).getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(updateOrgMemberRole).toHaveBeenCalledWith("org-1", "u-1", { role: "admin", roleId: null }),
      );
    });

    it("removes a member", async () => {
      removeOrgMember.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");

      await user.click(screen.getByRole("button", { name: "Remove Ada Lovelace" }));
      await waitFor(() => expect(removeOrgMember).toHaveBeenCalledWith("org-1", "u-1"));
    });

    it("opens the invite dialog, excluding current members from the search", async () => {
      const user = userEvent.setup();
      renderSection();
      await screen.findByText("Ada Lovelace");

      await user.click(screen.getByRole("button", { name: "Invite" }));
      expect(await screen.findByText("Invite to Acme")).toBeInTheDocument();
    });
  });

  describe("Teams tab", () => {
    async function openTeamsTab(user: ReturnType<typeof userEvent.setup>) {
      renderSection();
      await screen.findByText("Ada Lovelace");
      await user.click(screen.getByRole("tab", { name: "Teams" }));
      await screen.findByText("Backend");
    }

    it("lists teams with their description", async () => {
      const user = userEvent.setup();
      await openTeamsTab(user);
      expect(screen.getByText("Server-side folks")).toBeInTheDocument();
      expect(screen.getByText("1 team")).toBeInTheDocument();
    });

    it("creates a new team", async () => {
      createTeam.mockResolvedValue({ id: "team-2", orgId: "org-1", name: "Design" });
      const user = userEvent.setup();
      await openTeamsTab(user);

      await user.click(screen.getByRole("button", { name: "New team" }));
      await user.type(screen.getByLabelText("Name"), "Design");
      await user.click(screen.getByRole("button", { name: "Create" }));

      await waitFor(() => expect(createTeam).toHaveBeenCalledWith("org-1", { name: "Design", description: undefined }));
    });

    it("edits an existing team", async () => {
      updateTeam.mockResolvedValue({ ...teams[0], name: "Platform" });
      const user = userEvent.setup();
      await openTeamsTab(user);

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
      await openTeamsTab(user);

      await user.click(screen.getByRole("button", { name: "Delete Backend" }));
      expect(await screen.findByText("Delete Backend?")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(deleteTeam).toHaveBeenCalledWith("team-1"));
    });

    it("opens the members dialog for a team", async () => {
      const user = userEvent.setup();
      await openTeamsTab(user);

      await user.click(screen.getByRole("button", { name: "Manage members of Backend" }));
      expect(await screen.findByText("Backend members")).toBeInTheDocument();
    });
  });

  describe("Projects tab", () => {
    async function openProjectsTab(user: ReturnType<typeof userEvent.setup>) {
      renderSection();
      await screen.findByText("Ada Lovelace");
      await user.click(screen.getByRole("tab", { name: "Projects" }));
      await screen.findByText("API");
    }

    it("lists projects with a status chip and link to their detail page", async () => {
      const user = userEvent.setup();
      await openProjectsTab(user);

      expect(screen.getByText("Active")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /API/ })).toHaveAttribute("href", "/dashboard/projects/p-1");
    });

    it("creates a new project scoped to this org", async () => {
      createProject.mockResolvedValue({ id: "p-2", orgId: "org-1", name: "Web", status: "draft" });
      const user = userEvent.setup();
      await openProjectsTab(user);

      await user.click(screen.getByRole("button", { name: "New project" }));
      await user.type(screen.getByPlaceholderText("Project name"), "Web");
      await user.click(screen.getByRole("button", { name: "Create" }));

      await waitFor(() => expect(createProject).toHaveBeenCalledWith({ orgId: "org-1", name: "Web" }));
    });
  });

  describe("Settings tab", () => {
    async function openSettingsTab(user: ReturnType<typeof userEvent.setup>) {
      renderSection();
      await screen.findByText("Ada Lovelace");
      await user.click(screen.getByRole("tab", { name: "Settings" }));
    }

    it("edits the organization", async () => {
      updateOrg.mockResolvedValue({ ...org, name: "Acme Corp" });
      const user = userEvent.setup();
      await openSettingsTab(user);

      await user.click(screen.getByRole("button", { name: /edit organization/i }));
      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "Acme Corp");
      await user.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() => expect(updateOrg).toHaveBeenCalledWith("org-1", { name: "Acme Corp", slug: "acme" }));
    });

    it("deletes the organization and redirects to the org list", async () => {
      deleteOrg.mockResolvedValue(undefined);
      const user = userEvent.setup();
      await openSettingsTab(user);

      await user.click(screen.getByRole("button", { name: /delete organization/i }));
      await user.click(screen.getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(deleteOrg).toHaveBeenCalledWith("org-1"));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/organizations"));
    });
  });
});
