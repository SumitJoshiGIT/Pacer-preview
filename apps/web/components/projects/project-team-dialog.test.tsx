import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { OrgMember } from "@/lib/org-members-api";
import type { ProjectMember } from "@/lib/project-members-api";

const { listOrgMembers } = vi.hoisted(() => ({ listOrgMembers: vi.fn() }));
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers };
});

const { listProjectMembers, addProjectMember, updateProjectMemberRole, removeProjectMember } = vi.hoisted(() => ({
  listProjectMembers: vi.fn(),
  addProjectMember: vi.fn(),
  updateProjectMemberRole: vi.fn(),
  removeProjectMember: vi.fn(),
}));
vi.mock("@/lib/project-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-members-api")>("@/lib/project-members-api");
  return { ...actual, listProjectMembers, addProjectMember, updateProjectMemberRole, removeProjectMember };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

import { ProjectTeamDialog } from "./project-team-dialog";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };
const users = [
  { id: "u-1", name: "Ada Lovelace", email: "ada@example.com" },
  { id: "u-2", name: "Grace Hopper", email: "grace@example.com" },
];
const orgMembers: OrgMember[] = [
  { orgId: "org-1", userId: "u-1", role: "developer" },
  { orgId: "org-1", userId: "u-2", role: "admin" },
];
const projectMembers: ProjectMember[] = [{ projectId: "p-1", userId: "u-1", role: "Maintainer" }];

function renderDialog() {
  return render(<ProjectTeamDialog project={project} onOpenChange={vi.fn()} />, { wrapper: createQueryWrapper() });
}

describe("ProjectTeamDialog", () => {
  beforeEach(() => {
    listOrgMembers.mockReset();
    listProjectMembers.mockReset();
    addProjectMember.mockReset();
    updateProjectMemberRole.mockReset();
    removeProjectMember.mockReset();
    useUsersPicker.mockReturnValue({ data: { items: users, page: 1, limit: 100, total: 2 }, isLoading: false });
  });

  it("lists current team members resolved to names/emails", async () => {
    listOrgMembers.mockResolvedValue(orgMembers);
    listProjectMembers.mockResolvedValue(projectMembers);
    renderDialog();

    expect(screen.getByText("Team — API")).toBeInTheDocument();
    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("only offers org members not already on the project team", async () => {
    listOrgMembers.mockResolvedValue(orgMembers);
    listProjectMembers.mockResolvedValue(projectMembers);
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Ada Lovelace");

    await user.click(screen.getByText("Select an org member").closest("button")!);
    expect(screen.queryByRole("option", { name: "Ada Lovelace" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Grace Hopper" })).toBeInTheDocument();
  });

  it("shows guidance when the org has no members yet", async () => {
    listOrgMembers.mockResolvedValue([]);
    listProjectMembers.mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText(/add members to the organization first/i)).toBeInTheDocument();
  });

  it("adds a team member with a free-text role", async () => {
    listOrgMembers.mockResolvedValue(orgMembers);
    listProjectMembers.mockResolvedValue([]);
    addProjectMember.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText(/no team members yet/i);

    await user.click(screen.getByText("Select an org member").closest("button")!);
    await user.click(screen.getByRole("option", { name: "Ada Lovelace" }));
    await user.type(screen.getByPlaceholderText("Role"), "Contributor");
    await user.click(screen.getByRole("button", { name: /add team member/i }));

    await waitFor(() =>
      expect(addProjectMember).toHaveBeenCalledWith("p-1", { userId: "u-1", role: "Contributor" }),
    );
  });

  it("removes a team member", async () => {
    listOrgMembers.mockResolvedValue(orgMembers);
    listProjectMembers.mockResolvedValue(projectMembers);
    removeProjectMember.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Ada Lovelace");

    await user.click(screen.getByRole("button", { name: /remove ada lovelace/i }));
    await waitFor(() => expect(removeProjectMember).toHaveBeenCalledWith("p-1", "u-1"));
  });
});
