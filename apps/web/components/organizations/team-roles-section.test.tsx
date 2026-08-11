import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Org } from "@/lib/orgs-api";
import type { Team } from "@/lib/teams-api";
import type { Role } from "@/lib/roles-api";

const { useOrgsPicker } = vi.hoisted(() => ({ useOrgsPicker: vi.fn() }));
vi.mock("@/lib/use-orgs-picker", () => ({ useOrgsPicker }));

const { listTeams, listTeamMembers } = vi.hoisted(() => ({ listTeams: vi.fn(), listTeamMembers: vi.fn() }));
vi.mock("@/lib/teams-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/teams-api")>("@/lib/teams-api");
  return { ...actual, listTeams, listTeamMembers };
});

const { listOrgMembers } = vi.hoisted(() => ({ listOrgMembers: vi.fn() }));
vi.mock("@/lib/org-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/org-members-api")>("@/lib/org-members-api");
  return { ...actual, listOrgMembers };
});

const { useUsersPicker } = vi.hoisted(() => ({ useUsersPicker: vi.fn() }));
vi.mock("@/lib/use-users-picker", () => ({ useUsersPicker }));

const { listRoles, listPermissionCatalog } = vi.hoisted(() => ({ listRoles: vi.fn(), listPermissionCatalog: vi.fn() }));
vi.mock("@/lib/roles-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/roles-api")>("@/lib/roles-api");
  return { ...actual, listRoles, listPermissionCatalog };
});

import { TeamRolesSection } from "./team-roles-section";

const orgs: Org[] = [
  { id: "org-1", name: "Acme", slug: "acme" },
  { id: "org-2", name: "Globex", slug: "globex" },
];

const acmeTeams: Team[] = [{ id: "team-1", orgId: "org-1", name: "Backend" }];
const globexTeams: Team[] = [{ id: "team-2", orgId: "org-2", name: "Sales" }];

const adminRole: Role = { id: "role-admin", orgId: "org-1", scope: "org", name: "Admin", isSystem: true, systemKey: "admin" };

function renderSection() {
  return render(<TeamRolesSection />, { wrapper: createQueryWrapper() });
}

describe("TeamRolesSection", () => {
  beforeEach(() => {
    useOrgsPicker.mockReset();
    listTeams.mockReset();
    listTeamMembers.mockReset();
    listOrgMembers.mockReset();
    useUsersPicker.mockReset();
    listRoles.mockReset();
    listPermissionCatalog.mockReset();

    listTeamMembers.mockResolvedValue([]);
    listOrgMembers.mockResolvedValue([]);
    useUsersPicker.mockReturnValue({ data: { items: [], page: 1, limit: 100, total: 0 } });
    listRoles.mockResolvedValue([adminRole]);
    listPermissionCatalog.mockResolvedValue([]);

    listTeams.mockImplementation((orgId: string) =>
      Promise.resolve(orgId === "org-1" ? acmeTeams : globexTeams),
    );

    // The default-org selection is remembered in localStorage across real
    // visits (see team-roles-section.tsx) — clear it so each test starts
    // from "no remembered org" instead of leaking the previous test's pick.
    window.localStorage.clear();
  });

  it("shows an empty state with a link to organizations when the user has no orgs", async () => {
    useOrgsPicker.mockReturnValue({ data: { items: [], page: 1, limit: 100, total: 0 }, isLoading: false });
    renderSection();

    expect(await screen.findByText(/create one first/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /go to organizations/i })).toHaveAttribute(
      "href",
      "/dashboard/organizations",
    );
  });

  it("defaults the org picker to the first org and shows its teams", async () => {
    useOrgsPicker.mockReturnValue({ data: { items: orgs, page: 1, limit: 100, total: 2 }, isLoading: false });
    renderSection();

    expect(await screen.findByText("Backend")).toBeInTheDocument();
    expect(listTeams).toHaveBeenCalledWith("org-1");
  });

  it("switches to another org's teams via the picker", async () => {
    useOrgsPicker.mockReturnValue({ data: { items: orgs, page: 1, limit: 100, total: 2 }, isLoading: false });
    const user = userEvent.setup();
    renderSection();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Globex" }));

    expect(await screen.findByText("Sales")).toBeInTheDocument();
    expect(listTeams).toHaveBeenCalledWith("org-2");
  });

  it("shows the org's roles under the Roles tab", async () => {
    useOrgsPicker.mockReturnValue({ data: { items: orgs, page: 1, limit: 100, total: 2 }, isLoading: false });
    const user = userEvent.setup();
    renderSection();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("tab", { name: "Roles" }));
    await waitFor(() => expect(screen.getByText("Admin")).toBeInTheDocument());
  });

  it("defaults to the last org the user viewed here, not list order", async () => {
    window.localStorage.setItem("team-roles:last-org-id", "org-2");
    useOrgsPicker.mockReturnValue({ data: { items: orgs, page: 1, limit: 100, total: 2 }, isLoading: false });
    renderSection();

    expect(await screen.findByText("Sales")).toBeInTheDocument();
    expect(listTeams).toHaveBeenCalledWith("org-2");
    expect(screen.queryByText("Backend")).not.toBeInTheDocument();
  });

  it("falls back to the first org when the remembered org id is no longer in the list", async () => {
    window.localStorage.setItem("team-roles:last-org-id", "org-deleted");
    useOrgsPicker.mockReturnValue({ data: { items: orgs, page: 1, limit: 100, total: 2 }, isLoading: false });
    renderSection();

    expect(await screen.findByText("Backend")).toBeInTheDocument();
    expect(listTeams).toHaveBeenCalledWith("org-1");
  });

  it("remembers the org switched to via the picker for next time", async () => {
    useOrgsPicker.mockReturnValue({ data: { items: orgs, page: 1, limit: 100, total: 2 }, isLoading: false });
    const user = userEvent.setup();
    renderSection();
    await screen.findByText("Backend");

    await user.click(screen.getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Globex" }));
    await screen.findByText("Sales");

    expect(window.localStorage.getItem("team-roles:last-org-id")).toBe("org-2");
  });
});
