import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { Org } from "@/lib/orgs-api";

const { getProject, updateProject, deleteProject, leaveProject, getMyProjectPermissions } = vi.hoisted(() => ({
  getProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  leaveProject: vi.fn(),
  getMyProjectPermissions: vi.fn(),
}));
vi.mock("@/lib/projects-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/projects-api")>("@/lib/projects-api");
  return { ...actual, getProject, updateProject, deleteProject, leaveProject, getMyProjectPermissions };
});

const ALL_PROJECT_PERMISSIONS = [
  "project:manage",
  "project:members:read",
  "project:members:manage",
  "project:teams:read",
  "project:teams:manage",
  "project:invitations:revoke",
];

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession } }));

const { useOrgsPicker } = vi.hoisted(() => ({ useOrgsPicker: vi.fn() }));
vi.mock("@/lib/use-orgs-picker", () => ({ useOrgsPicker }));

// Pulled in transitively by ProjectGithubSection/ProjectTeamDialog/ProjectAnalyticsSection —
// stub their data fetches so this file stays focused on the detail shell itself.
vi.mock("@/lib/github-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/github-api")>("@/lib/github-api");
  return {
    ...actual,
    getRepository: vi.fn().mockResolvedValue(null),
    getCandidates: vi.fn().mockResolvedValue([]),
    getEvents: vi.fn().mockResolvedValue([]),
  };
});
vi.mock("@/lib/tasks-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/tasks-api")>("@/lib/tasks-api");
  return { ...actual, listProjectTasks: vi.fn().mockResolvedValue([]) };
});
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers: vi.fn().mockResolvedValue([]) };
});
const { listProjectMembers } = vi.hoisted(() => ({ listProjectMembers: vi.fn() }));
vi.mock("@/lib/project-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-members-api")>("@/lib/project-members-api");
  return { ...actual, listProjectMembers };
});
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker: () => ({ data: undefined, isLoading: false }) }));

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { ProjectDetailSection } from "./project-detail-section";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };
const project: Project = { id: "p-1", orgId: "org-1", name: "API", description: "Backend service", status: "active" };

function renderSection() {
  return render(<ProjectDetailSection projectId="p-1" />, { wrapper: createQueryWrapper() });
}

describe("ProjectDetailSection", () => {
  beforeEach(() => {
    getProject.mockReset();
    updateProject.mockReset();
    deleteProject.mockReset();
    leaveProject.mockReset();
    getMyProjectPermissions.mockReset();
    listProjectMembers.mockReset();
    useSession.mockReset();
    push.mockReset();
    useOrgsPicker.mockReturnValue({ data: { items: [org], page: 1, limit: 100, total: 1 } });
    getMyProjectPermissions.mockResolvedValue(ALL_PROJECT_PERMISSIONS);
    listProjectMembers.mockResolvedValue([]);
    useSession.mockReturnValue({ data: { user: { id: "u-1", email: "ada@example.com" } } });
  });

  it("renders the project name, org, description and status chip once loaded", async () => {
    getProject.mockResolvedValue(project);
    renderSection();

    expect(await screen.findByRole("heading", { name: "API" })).toBeInTheDocument();
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.getByText("Backend service")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("shows an error state when the project fails to load", async () => {
    getProject.mockRejectedValue(new Error("not found"));
    renderSection();
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to projects/i })).toHaveAttribute("href", "/dashboard/projects");
  });

  it("edits the project from the Settings tab", async () => {
    getProject.mockResolvedValue(project);
    updateProject.mockResolvedValue({ ...project, name: "API v2" });
    const user = userEvent.setup();
    renderSection();

    await screen.findByRole("heading", { name: "API" });
    await user.click(screen.getByRole("tab", { name: "Settings" }));
    await user.click(screen.getByRole("button", { name: /edit project/i }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "API v2");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith("p-1", { name: "API v2", description: "Backend service", status: "active" }),
    );
  });

  it("deletes the project and redirects to the projects list", async () => {
    getProject.mockResolvedValue(project);
    deleteProject.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSection();

    await screen.findByRole("heading", { name: "API" });
    await user.click(screen.getByRole("tab", { name: "Settings" }));
    await user.click(screen.getByRole("button", { name: /delete project/i }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith("p-1"));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/projects"));
  });

  describe("permission gating", () => {
    it("hides Edit/Delete/Manage team when the caller has no project permissions at all", async () => {
      getProject.mockResolvedValue(project);
      getMyProjectPermissions.mockResolvedValue([]);
      renderSection();

      await screen.findByRole("heading", { name: "API" });
      const user = userEvent.setup();
      await user.click(screen.getByRole("tab", { name: "Settings" }));

      await waitFor(() => expect(screen.queryByRole("button", { name: /edit project/i })).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: /delete project/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /manage team/i })).not.toBeInTheDocument();
    });

    it("shows Manage team (read-only) with only project:members:read, but not Edit or Delete", async () => {
      getProject.mockResolvedValue(project);
      getMyProjectPermissions.mockResolvedValue(["project:members:read"]);
      renderSection();

      await screen.findByRole("heading", { name: "API" });
      const user = userEvent.setup();
      await user.click(screen.getByRole("tab", { name: "Settings" }));

      await waitFor(() => expect(screen.getByRole("button", { name: /manage team/i })).toBeInTheDocument());
      expect(screen.queryByRole("button", { name: /edit project/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /delete project/i })).not.toBeInTheDocument();
    });
  });

  describe("Leave project", () => {
    it("shows a Leave project button when the caller is a direct member, and leaving redirects to the projects list", async () => {
      getProject.mockResolvedValue(project);
      listProjectMembers.mockResolvedValue([{ projectId: "p-1", userId: "u-1", role: "Owner" }]);
      leaveProject.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderSection();

      await screen.findByRole("heading", { name: "API" });
      await user.click(screen.getByRole("tab", { name: "Settings" }));
      await waitFor(() => expect(screen.getByRole("button", { name: /leave project/i })).toBeInTheDocument());

      await user.click(screen.getByRole("button", { name: /leave project/i }));
      await user.click(screen.getByRole("button", { name: "Leave" }));

      await waitFor(() => expect(leaveProject).toHaveBeenCalledWith("p-1"));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/projects"));
    });

    it("does not show Leave project when the caller has no direct membership", async () => {
      getProject.mockResolvedValue(project);
      listProjectMembers.mockResolvedValue([{ projectId: "p-1", userId: "someone-else", role: "Owner" }]);
      renderSection();

      await screen.findByRole("heading", { name: "API" });
      const user = userEvent.setup();
      await user.click(screen.getByRole("tab", { name: "Settings" }));

      await waitFor(() => expect(screen.getByRole("button", { name: /edit project/i })).toBeInTheDocument());
      expect(screen.queryByRole("button", { name: /leave project/i })).not.toBeInTheDocument();
    });
  });
});
