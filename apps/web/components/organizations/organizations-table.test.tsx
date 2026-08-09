import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrganizationsTable } from "./organizations-table";
import type { Org } from "@/lib/orgs-api";

const orgs: Org[] = [
  { id: "org-1", name: "Acme", slug: "acme", createdAt: "2026-01-15T00:00:00.000Z" },
];

const baseProps = {
  orgs: [] as Org[],
  isLoading: false,
  isError: false,
  errorMessage: null as string | null,
  onRetry: vi.fn(),
  onCreate: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onManageMembers: vi.fn(),
};

describe("OrganizationsTable", () => {
  it("shows a retry affordance in the error state", async () => {
    const onRetry = vi.fn();
    render(<OrganizationsTable {...baseProps} isError errorMessage="Network error" onRetry={onRetry} />);
    expect(screen.getByText("Network error")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("shows skeleton rows while loading", () => {
    const { container } = render(<OrganizationsTable {...baseProps} isLoading />);
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("shows an empty state with a create affordance when there are no orgs", async () => {
    const onCreate = vi.fn();
    render(<OrganizationsTable {...baseProps} orgs={[]} onCreate={onCreate} />);
    expect(screen.getByText("No organizations yet.")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /create one/i }));
    expect(onCreate).toHaveBeenCalled();
  });

  it("renders a row per org with formatted date and wires up row actions", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onManageMembers = vi.fn();
    render(
      <OrganizationsTable
        {...baseProps}
        orgs={orgs}
        onEdit={onEdit}
        onDelete={onDelete}
        onManageMembers={onManageMembers}
      />,
    );

    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.getByText("acme")).toBeInTheDocument();
    expect(screen.getByText("Jan 15, 2026")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Manage members of Acme" }));
    expect(onManageMembers).toHaveBeenCalledWith(orgs[0]);

    await user.click(screen.getByRole("button", { name: "Edit Acme" }));
    expect(onEdit).toHaveBeenCalledWith(orgs[0]);

    await user.click(screen.getByRole("button", { name: "Delete Acme" }));
    expect(onDelete).toHaveBeenCalledWith(orgs[0]);
  });

  it("renders an em dash when createdAt is missing", () => {
    render(<OrganizationsTable {...baseProps} orgs={[{ id: "org-2", name: "NoDate", slug: "no-date" }]} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
