import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrganizationFormDialog } from "./organization-form-dialog";
import type { Org } from "@/lib/orgs-api";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };

describe("OrganizationFormDialog", () => {
  it("renders empty fields and a 'Create' submit button in create mode", () => {
    render(
      <OrganizationFormDialog
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        isSubmitting={false}
        error={null}
      />,
    );
    expect(screen.getByText("New organization")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();
  });

  it("disables Create until a name is entered", async () => {
    const user = userEvent.setup();
    render(<OrganizationFormDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} isSubmitting={false} error={null} />);

    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "Acme");
    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled();
  });

  it("pre-fills fields and shows 'Save changes' in edit mode", () => {
    render(
      <OrganizationFormDialog
        open
        onOpenChange={vi.fn()}
        org={org}
        onSubmit={vi.fn()}
        isSubmitting={false}
        error={null}
      />,
    );
    expect(screen.getByText("Edit organization")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Acme");
    expect(screen.getByLabelText("Slug")).toHaveValue("acme");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("submits the trimmed name/slug, and omits an empty slug", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<OrganizationFormDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} isSubmitting={false} error={null} />);

    await user.type(screen.getByLabelText("Name"), "New Org");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "New Org", slug: undefined });
  });

  it("submits a trimmed slug when one is entered", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<OrganizationFormDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} isSubmitting={false} error={null} />);

    await user.type(screen.getByLabelText("Name"), "New Org");
    await user.type(screen.getByLabelText("Slug"), "  new-org  ");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "New Org", slug: "new-org" });
  });

  it("disables the submit button and shows saving text while isSubmitting", () => {
    render(
      <OrganizationFormDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} isSubmitting error={null} />,
    );
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
  });

  it("renders the error message when provided", () => {
    render(
      <OrganizationFormDialog
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        isSubmitting={false}
        error="Slug already taken"
      />,
    );
    expect(screen.getByText("Slug already taken")).toBeInTheDocument();
  });

  it("resets fields to blank when reopened in create mode after being closed", () => {
    const { rerender } = render(
      <OrganizationFormDialog open={false} onOpenChange={vi.fn()} onSubmit={vi.fn()} isSubmitting={false} error={null} />,
    );
    rerender(
      <OrganizationFormDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} isSubmitting={false} error={null} />,
    );
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });
});
