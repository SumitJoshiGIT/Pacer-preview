import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TeamFormDialog } from "./team-form-dialog";
import type { Team } from "@/lib/teams-api";

const team: Team = { id: "team-1", orgId: "org-1", name: "Backend", description: "Server-side folks" };

const baseProps = {
  open: true,
  onOpenChange: vi.fn(),
  onSubmit: vi.fn(),
  isSubmitting: false,
  error: null as string | null,
};

describe("TeamFormDialog", () => {
  beforeEach(() => {
    baseProps.onOpenChange.mockReset();
    baseProps.onSubmit.mockReset();
  });

  it("renders the create-mode copy with empty fields when no team is given", () => {
    render(<TeamFormDialog {...baseProps} />);
    expect(screen.getByText("New team")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByLabelText("Description")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();
  });

  it("disables Create until a name is entered", async () => {
    const user = userEvent.setup();
    render(<TeamFormDialog {...baseProps} />);

    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "Backend");
    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled();
  });

  it("pre-fills the edit-mode copy and fields from the given team", () => {
    render(<TeamFormDialog {...baseProps} team={team} />);
    expect(screen.getByText("Edit team")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Backend");
    expect(screen.getByLabelText("Description")).toHaveValue("Server-side folks");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("submits the trimmed name and description", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<TeamFormDialog {...baseProps} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Name"), "  Platform  ");
    await user.type(screen.getByLabelText("Description"), "  Infra team  ");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "  Platform  ", description: "Infra team" });
  });

  it("submits undefined description when left blank", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<TeamFormDialog {...baseProps} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Name"), "Platform");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "Platform", description: undefined });
  });

  it("disables the submit button and shows saving text while submitting", () => {
    render(<TeamFormDialog {...baseProps} isSubmitting />);
    const button = screen.getByRole("button", { name: "Saving..." });
    expect(button).toBeDisabled();
  });

  it("shows an error message when given one", () => {
    render(<TeamFormDialog {...baseProps} error="Name already taken." />);
    expect(screen.getByText("Name already taken.")).toBeInTheDocument();
  });

  it("resets fields to the new team's values when reopened with a different team", () => {
    const { rerender } = render(<TeamFormDialog {...baseProps} team={team} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Backend");

    const other: Team = { id: "team-2", orgId: "org-1", name: "Design" };
    rerender(<TeamFormDialog {...baseProps} open={false} team={other} />);
    rerender(<TeamFormDialog {...baseProps} open={true} team={other} />);

    expect(screen.getByLabelText("Name")).toHaveValue("Design");
    expect(screen.getByLabelText("Description")).toHaveValue("");
  });
});
