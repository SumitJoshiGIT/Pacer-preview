import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectFormDialog } from "./project-form-dialog";
import type { Org } from "@/lib/orgs-api";
import type { Project } from "@/lib/projects-api";

const orgs: Org[] = [
  { id: "org-1", name: "Acme", slug: "acme" },
  { id: "org-2", name: "Beta", slug: "beta" },
];
const project: Project = { id: "p-1", orgId: "org-1", name: "API", description: "Backend", status: "active" };

describe("ProjectFormDialog", () => {
  it("renders in create mode with an org already selected", () => {
    render(<ProjectFormDialog open onOpenChange={vi.fn()} orgs={orgs} onSubmit={vi.fn()} isSubmitting={false} error={null} />);
    expect(screen.getByText("New project")).toBeInTheDocument();
  });

  it("disables Create until a name is entered — a live-looking button that silently does nothing on click is worse than a disabled one", async () => {
    const user = userEvent.setup();
    render(<ProjectFormDialog open onOpenChange={vi.fn()} orgs={orgs} onSubmit={vi.fn()} isSubmitting={false} error={null} />);

    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();

    await user.type(screen.getByLabelText("Name"), "New Project");
    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled();

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "   ");
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it("disables Create when there is no org to assign", () => {
    render(<ProjectFormDialog open onOpenChange={vi.fn()} orgs={[]} onSubmit={vi.fn()} isSubmitting={false} error={null} />);
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it("submits orgId/name/status on create", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<ProjectFormDialog open onOpenChange={vi.fn()} orgs={orgs} onSubmit={onSubmit} isSubmitting={false} error={null} />);

    await user.type(screen.getByLabelText("Name"), "New Project");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith({ orgId: "org-1", name: "New Project", description: undefined, status: "draft" });
  });

  it("shows the org as read-only text and excludes orgId from the submitted payload in edit mode", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <ProjectFormDialog open onOpenChange={vi.fn()} project={project} orgs={orgs} onSubmit={onSubmit} isSubmitting={false} error={null} />,
    );

    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeNull(); // status select still present

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "API", description: "Backend", status: "active" });
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("orgId");
  });

  it("shows the error message when provided", () => {
    render(<ProjectFormDialog open onOpenChange={vi.fn()} orgs={orgs} onSubmit={vi.fn()} isSubmitting={false} error="Name is required" />);
    expect(screen.getByText("Name is required")).toBeInTheDocument();
  });
});
