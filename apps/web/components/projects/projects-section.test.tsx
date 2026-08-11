import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Org } from "@/lib/orgs-api";
import type { Project } from "@/lib/projects-api";

const { listProjects, createProject, updateProject, deleteProject } = vi.hoisted(() => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
}));
vi.mock("@/lib/projects-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/projects-api")>("@/lib/projects-api");
  return { ...actual, listProjects, createProject, updateProject, deleteProject };
});

const { useOrgsPicker } = vi.hoisted(() => ({ useOrgsPicker: vi.fn() }));
vi.mock("@/lib/use-orgs-picker", () => ({ useOrgsPicker }));

vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers: vi.fn().mockResolvedValue([]) };
});
vi.mock("@/lib/project-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-members-api")>("@/lib/project-members-api");
  return { ...actual, listProjectMembers: vi.fn().mockResolvedValue([]) };
});
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker: () => ({ data: undefined, isLoading: false }) }));

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { ProjectsSection } from "./projects-section";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };
const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active", createdAt: "2026-01-15T00:00:00.000Z" };

function renderSection() {
  return render(<ProjectsSection />, { wrapper: createQueryWrapper() });
}

describe("ProjectsSection", () => {
  beforeEach(() => {
    listProjects.mockReset();
    createProject.mockReset();
    updateProject.mockReset();
    deleteProject.mockReset();
    push.mockReset();
    useOrgsPicker.mockReturnValue({ data: { items: [org], page: 1, limit: 100, total: 1 } });
  });

  it("lists projects and resolves their org name", async () => {
    listProjects.mockResolvedValue({ items: [project], page: 1, limit: 20, total: 1 });
    renderSection();
    expect(await screen.findByText("API")).toBeInTheDocument();
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });

  it("disables 'New project' when there are no organizations yet", async () => {
    useOrgsPicker.mockReturnValue({ data: { items: [], page: 1, limit: 100, total: 0 } });
    listProjects.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    renderSection();
    await screen.findByText("No projects yet.");
    expect(screen.getByRole("button", { name: /new project/i })).toBeDisabled();
  });

  it("creates a project through the dialog", async () => {
    listProjects.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    createProject.mockResolvedValue({ ...project, id: "p-2", name: "Worker" });
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("No projects yet.");
    await user.click(screen.getByRole("button", { name: /new project/i }));
    await user.type(screen.getByLabelText("Name"), "Worker");
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() =>
      expect(createProject).toHaveBeenCalledWith({ orgId: "org-1", name: "Worker", description: undefined, status: "draft" }),
    );
  });

  it("filters the project list by organization", async () => {
    listProjects.mockResolvedValue({ items: [project], page: 1, limit: 20, total: 1 });
    const user = userEvent.setup();
    renderSection();
    await screen.findByText("API");

    await user.click(screen.getByText("All organizations").closest("button")!);
    await user.click(screen.getByRole("option", { name: "Acme" }));

    await waitFor(() =>
      expect(listProjects).toHaveBeenCalledWith(expect.objectContaining({ orgId: "org-1", page: 1 })),
    );
  });

  it("searches projects by name, debounced", async () => {
    listProjects.mockResolvedValue({ items: [project], page: 1, limit: 20, total: 1 });
    const user = userEvent.setup();
    renderSection();
    await screen.findByText("API");
    listProjects.mockClear();

    await user.type(screen.getByPlaceholderText("Search projects..."), "api");

    await waitFor(() =>
      expect(listProjects).toHaveBeenCalledWith(expect.objectContaining({ search: "api", page: 1 })),
    );
  });

  it("deletes a project after confirmation", async () => {
    listProjects.mockResolvedValue({ items: [project], page: 1, limit: 20, total: 1 });
    deleteProject.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("API");
    await user.click(screen.getByRole("button", { name: "Delete API" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith("p-1"));
  });
});
