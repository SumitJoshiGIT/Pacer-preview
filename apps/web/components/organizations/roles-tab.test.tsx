import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Role, Permission } from "@/lib/roles-api";

const { listRoles, createRole, updateRole, deleteRole, listRolePermissions, setRolePermissions, listPermissionCatalog } =
  vi.hoisted(() => ({
    listRoles: vi.fn(),
    createRole: vi.fn(),
    updateRole: vi.fn(),
    deleteRole: vi.fn(),
    listRolePermissions: vi.fn(),
    setRolePermissions: vi.fn(),
    listPermissionCatalog: vi.fn(),
  }));
vi.mock("@/lib/roles-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/roles-api")>("@/lib/roles-api");
  return {
    ...actual,
    listRoles,
    createRole,
    updateRole,
    deleteRole,
    listRolePermissions,
    setRolePermissions,
    listPermissionCatalog,
  };
});

import { RolesTab } from "./roles-tab";

const catalog: Permission[] = [
  { key: "org:members:read", scope: "org", description: "View organization members" },
  { key: "org:members:manage", scope: "org", description: "Invite, remove, or change member roles" },
  { key: "project:read", scope: "project", description: "View project details" },
];

const adminRole: Role = { id: "role-admin", orgId: "org-1", scope: "org", name: "Admin", isSystem: true, systemKey: "admin" };
const customRole: Role = { id: "role-custom", orgId: "org-1", scope: "org", name: "Support", isSystem: false };

function renderTab() {
  return render(<RolesTab orgId="org-1" />, { wrapper: createQueryWrapper() });
}

describe("RolesTab", () => {
  beforeEach(() => {
    listRoles.mockReset();
    createRole.mockReset();
    updateRole.mockReset();
    deleteRole.mockReset();
    listRolePermissions.mockReset();
    setRolePermissions.mockReset();
    listPermissionCatalog.mockReset();
    listPermissionCatalog.mockResolvedValue(catalog);
  });

  it("lists roles grouped by scope, with a Protected badge on system roles", async () => {
    listRoles.mockResolvedValue([adminRole, customRole]);
    renderTab();

    await screen.findByText("Admin");
    expect(screen.getByText("Support")).toBeInTheDocument();
    expect(screen.getByText("Organization roles")).toBeInTheDocument();
    expect(screen.getByText("Admin").closest("li")).toHaveTextContent("Protected");
    expect(screen.getByText("Support").closest("li")).not.toHaveTextContent("Protected");
  });

  it("does not show a delete button for a system role, but does for a custom role", async () => {
    listRoles.mockResolvedValue([adminRole, customRole]);
    renderTab();
    await screen.findByText("Admin");

    expect(
      within(screen.getByText("Admin").closest("li")!).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByText("Support").closest("li")!).getByRole("button", { name: /delete support/i }),
    ).toBeInTheDocument();
  });

  it("expands a system role to show its permissions as read-only (disabled checkboxes, no Save)", async () => {
    listRoles.mockResolvedValue([adminRole]);
    listRolePermissions.mockResolvedValue(["org:members:read", "org:members:manage"]);
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Admin");

    await user.click(screen.getByText("Admin"));
    await screen.findByText("org:members:read");

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(2); // only org-scope permissions from the catalog
    checkboxes.forEach((cb) => expect(cb).toBeDisabled());
    expect(screen.queryByRole("button", { name: /save permissions/i })).not.toBeInTheDocument();
  });

  it("creates a custom role with the selected scope and name", async () => {
    listRoles.mockResolvedValue([]);
    createRole.mockResolvedValue({ ...customRole });
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole("button", { name: "New role" }));
    await user.type(screen.getByPlaceholderText("Role name"), "Support");
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(createRole).toHaveBeenCalledWith("org-1", { scope: "org", name: "Support" }));
  });

  it("does not show an edit button for a system role, but does for a custom role", async () => {
    listRoles.mockResolvedValue([adminRole, customRole]);
    renderTab();
    await screen.findByText("Admin");

    expect(
      within(screen.getByText("Admin").closest("li")!).queryByRole("button", { name: /edit/i }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByText("Support").closest("li")!).getByRole("button", { name: /edit support/i }),
    ).toBeInTheDocument();
  });

  it("renames a custom role and updates its description", async () => {
    listRoles.mockResolvedValue([customRole]);
    updateRole.mockResolvedValue({ ...customRole, name: "Support Lead", description: "Handles tickets" });
    const user = userEvent.setup();
    renderTab();
    const row = await screen.findByText("Support").then((el) => el.closest("li")!);

    await user.click(within(row).getByRole("button", { name: /edit support/i }));
    const nameInput = screen.getByPlaceholderText("Role name");
    await user.clear(nameInput);
    await user.type(nameInput, "Support Lead");
    await user.type(screen.getByPlaceholderText("Description (optional)"), "Handles tickets");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(updateRole).toHaveBeenCalledWith("org-1", "role-custom", {
        name: "Support Lead",
        description: "Handles tickets",
      }),
    );
  });

  it("cancels a rename without calling updateRole", async () => {
    listRoles.mockResolvedValue([customRole]);
    const user = userEvent.setup();
    renderTab();
    const row = await screen.findByText("Support").then((el) => el.closest("li")!);

    await user.click(within(row).getByRole("button", { name: /edit support/i }));
    await user.type(screen.getByPlaceholderText("Role name"), " edited");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(updateRole).not.toHaveBeenCalled();
    expect(screen.getByText("Support")).toBeInTheDocument();
  });

  it("deletes a custom role", async () => {
    listRoles.mockResolvedValue([customRole]);
    deleteRole.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Support");

    await user.click(screen.getByRole("button", { name: /delete support/i }));
    await waitFor(() => expect(deleteRole).toHaveBeenCalledWith("org-1", "role-custom"));
  });

  it("edits a custom role's permissions and saves the full replacement set", async () => {
    listRoles.mockResolvedValue([customRole]);
    listRolePermissions.mockResolvedValue(["org:members:read"]);
    setRolePermissions.mockResolvedValue(["org:members:read", "org:members:manage"]);
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("Support");

    await user.click(screen.getByText("Support"));
    await screen.findByText("org:members:read");

    const saveButton = screen.getByRole("button", { name: /save permissions/i });
    expect(saveButton).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: /org:members:manage/i }));
    expect(saveButton).toBeEnabled();

    await user.click(saveButton);
    await waitFor(() =>
      expect(setRolePermissions).toHaveBeenCalledWith(
        "org-1",
        "role-custom",
        expect.arrayContaining(["org:members:read", "org:members:manage"]),
      ),
    );
  });
});
