import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Org } from "@/lib/orgs-api";
import type { OrgMember } from "@/lib/org-members-api";

const { listOrgMembers, addOrgMember, updateOrgMemberRole, removeOrgMember } = vi.hoisted(() => ({
  listOrgMembers: vi.fn(),
  addOrgMember: vi.fn(),
  updateOrgMemberRole: vi.fn(),
  removeOrgMember: vi.fn(),
}));
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers, addOrgMember, updateOrgMemberRole, removeOrgMember };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

import { OrgMembersDialog } from "./org-members-dialog";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };
const users = [
  { id: "u-1", name: "Ada Lovelace", email: "ada@example.com" },
  { id: "u-2", name: "Grace Hopper", email: "grace@example.com" },
];
const members: OrgMember[] = [{ orgId: "org-1", userId: "u-1", role: "developer" }];

function renderDialog(orgProp: Org | null = org) {
  return render(<OrgMembersDialog org={orgProp} onOpenChange={vi.fn()} />, { wrapper: createQueryWrapper() });
}

describe("OrgMembersDialog", () => {
  beforeEach(() => {
    listOrgMembers.mockReset();
    addOrgMember.mockReset();
    updateOrgMemberRole.mockReset();
    removeOrgMember.mockReset();
    useUsersPicker.mockReturnValue({ data: { items: users, page: 1, limit: 100, total: 2 }, isLoading: false });
  });

  it("renders the org name in the title and lists existing members", async () => {
    listOrgMembers.mockResolvedValue(members);
    renderDialog();

    expect(screen.getByText("Members — Acme")).toBeInTheDocument();
    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("shows an empty state when there are no members", async () => {
    listOrgMembers.mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText("No members yet.")).toBeInTheDocument();
  });

  it("excludes existing members from the add-member picker", async () => {
    listOrgMembers.mockResolvedValue(members);
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Ada Lovelace");

    await user.click(screen.getByText("Select a user").closest("button")!);
    expect(screen.queryByText("Ada Lovelace (ada@example.com)")).not.toBeInTheDocument();
    expect(screen.getByText("Grace Hopper (grace@example.com)")).toBeInTheDocument();
  });

  it("removes a member when the remove button is clicked", async () => {
    listOrgMembers.mockResolvedValue(members);
    removeOrgMember.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Ada Lovelace");

    await user.click(screen.getByRole("button", { name: /remove ada lovelace/i }));
    await waitFor(() => expect(removeOrgMember).toHaveBeenCalledWith("org-1", "u-1"));
  });

  it("shows an error message when adding a member fails", async () => {
    listOrgMembers.mockResolvedValue([]);
    addOrgMember.mockRejectedValue(new Error("network down"));
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("No members yet.");

    await user.click(screen.getByText("Select a user").closest("button")!);
    await user.click(screen.getByText("Ada Lovelace (ada@example.com)"));
    await user.click(screen.getByRole("button", { name: /add member/i }));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });
});
