import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DeleteOrgAlertDialog } from "./delete-org-alert-dialog";
import type { Org } from "@/lib/orgs-api";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };

describe("DeleteOrgAlertDialog", () => {
  it("is closed (not rendered) when org is null", () => {
    render(<DeleteOrgAlertDialog org={null} onOpenChange={vi.fn()} onConfirm={vi.fn()} isDeleting={false} error={null} />);
    expect(screen.queryByText(/delete/i)).not.toBeInTheDocument();
  });

  it("shows the org name in the confirmation title", () => {
    render(<DeleteOrgAlertDialog org={org} onOpenChange={vi.fn()} onConfirm={vi.fn()} isDeleting={false} error={null} />);
    expect(screen.getByText("Delete Acme?")).toBeInTheDocument();
  });

  it("calls onConfirm when the destructive action is clicked", async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<DeleteOrgAlertDialog org={org} onOpenChange={vi.fn()} onConfirm={onConfirm} isDeleting={false} error={null} />);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("disables both actions and shows progress text while isDeleting", () => {
    render(<DeleteOrgAlertDialog org={org} onOpenChange={vi.fn()} onConfirm={vi.fn()} isDeleting error={null} />);
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("renders the error message when provided", () => {
    render(<DeleteOrgAlertDialog org={org} onOpenChange={vi.fn()} onConfirm={vi.fn()} isDeleting={false} error="Org has active projects" />);
    expect(screen.getByText("Org has active projects")).toBeInTheDocument();
  });
});
