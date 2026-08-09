import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectsTable } from "./projects-table";
import type { Org } from "@/lib/orgs-api";
import type { Project } from "@/lib/projects-api";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };
const project: Project = {
  id: "p-1",
  orgId: "org-1",
  name: "API",
  status: "active",
  createdAt: "2026-01-15T00:00:00.000Z",
};

const baseProps = {
  projects: [] as Project[],
  orgsById: new Map<string, Org>(),
  isLoading: false,
  isError: false,
  errorMessage: null as string | null,
  onRetry: vi.fn(),
  onCreate: vi.fn(),
  canCreate: true,
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onManageTeam: vi.fn(),
};

describe("ProjectsTable", () => {
  beforeEach(() => {
    push.mockReset();
  });

  it("renders an error state with retry", async () => {
    const onRetry = vi.fn();
    render(<ProjectsTable {...baseProps} isError errorMessage="Boom" onRetry={onRetry} />);
    expect(screen.getByText("Boom")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders loading skeletons", () => {
    const { container } = render(<ProjectsTable {...baseProps} isLoading />);
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("disables the create button in the empty state when canCreate is false", () => {
    render(<ProjectsTable {...baseProps} projects={[]} canCreate={false} />);
    expect(screen.getByRole("button", { name: /create project/i })).toBeDisabled();
    expect(screen.getByText("Create an organization first.")).toBeInTheDocument();
  });

  it("resolves the org name via orgsById, falling back to the raw id", () => {
    render(<ProjectsTable {...baseProps} projects={[project]} orgsById={new Map([[org.id, org]])} />);
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });

  it("falls back to the raw orgId when the org isn't in the map", () => {
    render(<ProjectsTable {...baseProps} projects={[project]} orgsById={new Map()} />);
    expect(screen.getByText("org-1")).toBeInTheDocument();
  });

  it("navigates to the project detail page when a row is clicked", async () => {
    render(<ProjectsTable {...baseProps} projects={[project]} orgsById={new Map([[org.id, org]])} />);
    await userEvent.setup().click(screen.getByText("API"));
    expect(push).toHaveBeenCalledWith("/dashboard/projects/p-1");
  });

  it("stops row-click navigation from firing when an action button is clicked", async () => {
    const onEdit = vi.fn();
    render(
      <ProjectsTable
        {...baseProps}
        projects={[project]}
        orgsById={new Map([[org.id, org]])}
        onEdit={onEdit}
      />,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Edit API" }));
    expect(onEdit).toHaveBeenCalledWith(project);
    expect(push).not.toHaveBeenCalled();
  });

  it("renders the right status chip label per project status", () => {
    render(
      <ProjectsTable
        {...baseProps}
        projects={[{ ...project, status: "draft" }]}
        orgsById={new Map([[org.id, org]])}
      />,
    );
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });
});
