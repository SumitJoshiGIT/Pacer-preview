import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DeleteTeamAlertDialog } from "./delete-team-alert-dialog";
import type { Team } from "@/lib/teams-api";

const team: Team = { id: "team-1", orgId: "org-1", name: "Backend" };

const baseProps = {
  onOpenChange: vi.fn(),
  onConfirm: vi.fn(),
  isDeleting: false,
  error: null as string | null,
};

describe("DeleteTeamAlertDialog", () => {
  beforeEach(() => {
    baseProps.onOpenChange.mockReset();
    baseProps.onConfirm.mockReset();
  });

  it("is closed when no team is given", () => {
    render(<DeleteTeamAlertDialog {...baseProps} team={null} />);
    expect(screen.queryByText(/delete/i)).not.toBeInTheDocument();
  });

  it("names the team in the confirmation copy", () => {
    render(<DeleteTeamAlertDialog {...baseProps} team={team} />);
    expect(screen.getByText("Delete Backend?")).toBeInTheDocument();
  });

  it("calls onConfirm when the destructive action is clicked", async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<DeleteTeamAlertDialog {...baseProps} team={team} onConfirm={onConfirm} />);

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("calls onOpenChange when cancelled", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<DeleteTeamAlertDialog {...baseProps} team={team} onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("disables both actions and shows deleting text while in flight", () => {
    render(<DeleteTeamAlertDialog {...baseProps} team={team} isDeleting />);
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("shows an error message when given one", () => {
    render(<DeleteTeamAlertDialog {...baseProps} team={team} error="Team still has project access." />);
    expect(screen.getByText("Team still has project access.")).toBeInTheDocument();
  });
});
