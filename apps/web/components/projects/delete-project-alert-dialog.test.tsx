import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DeleteProjectAlertDialog } from "./delete-project-alert-dialog";
import type { Project } from "@/lib/projects-api";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

describe("DeleteProjectAlertDialog", () => {
  it("is not rendered when project is null", () => {
    render(<DeleteProjectAlertDialog project={null} onOpenChange={vi.fn()} onConfirm={vi.fn()} isDeleting={false} error={null} />);
    expect(screen.queryByText(/delete/i)).not.toBeInTheDocument();
  });

  it("shows the project name and confirms deletion", async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<DeleteProjectAlertDialog project={project} onOpenChange={vi.fn()} onConfirm={onConfirm} isDeleting={false} error={null} />);

    expect(screen.getByText("Delete API?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("disables actions while deleting", () => {
    render(<DeleteProjectAlertDialog project={project} onOpenChange={vi.fn()} onConfirm={vi.fn()} isDeleting error={null} />);
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
  });
});
