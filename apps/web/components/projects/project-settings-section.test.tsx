import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Org } from "@/lib/orgs-api";
import type { Project } from "@/lib/projects-api";

const { getProject, getMyProjectPermissions } = vi.hoisted(() => ({
  getProject: vi.fn(),
  getMyProjectPermissions: vi.fn(),
}));
vi.mock("@/lib/projects-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/projects-api")>("@/lib/projects-api");
  return { ...actual, getProject, getMyProjectPermissions };
});

const { useOrgsPicker } = vi.hoisted(() => ({ useOrgsPicker: vi.fn() }));
vi.mock("@/lib/use-orgs-picker", () => ({ useOrgsPicker }));

const { listProjectMembers } = vi.hoisted(() => ({ listProjectMembers: vi.fn() }));
vi.mock("@/lib/project-members-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/project-members-api")>("@/lib/project-members-api");
  return { ...actual, listProjectMembers };
});

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession } }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ProjectSettingsSection } from "./project-settings-section";

const org: Org = { id: "org-1", name: "Acme", slug: "acme" };
const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

function renderSection() {
  return render(<ProjectSettingsSection projectId="p-1" />, { wrapper: createQueryWrapper() });
}

describe("ProjectSettingsSection", () => {
  beforeEach(() => {
    getProject.mockReset();
    getMyProjectPermissions.mockReset();
    listProjectMembers.mockReset();
    useOrgsPicker.mockReset();
    useSession.mockReset();

    getProject.mockResolvedValue(project);
    listProjectMembers.mockResolvedValue([]);
    useOrgsPicker.mockReturnValue({ data: { items: [org], page: 1, limit: 100, total: 1 } });
    useSession.mockReturnValue({ data: { user: { id: "u-1" } } });
  });

  it("shows no action buttons when the user has no manage permissions and isn't a direct member", async () => {
    getMyProjectPermissions.mockResolvedValue([]);
    renderSection();

    await waitFor(() => expect(getMyProjectPermissions).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /edit project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /manage team/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /leave project/i })).not.toBeInTheDocument();
  });

  it("shows edit/delete when the user has project:manage", async () => {
    getMyProjectPermissions.mockResolvedValue(["project:manage"]);
    renderSection();

    expect(await screen.findByRole("button", { name: /edit project/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete project/i })).toBeInTheDocument();
  });

  it("shows manage team when the user can read members or teams", async () => {
    getMyProjectPermissions.mockResolvedValue(["project:members:read"]);
    renderSection();

    expect(await screen.findByRole("button", { name: /manage team/i })).toBeInTheDocument();
  });

  it("shows leave project only for a direct member", async () => {
    getMyProjectPermissions.mockResolvedValue([]);
    listProjectMembers.mockResolvedValue([{ userId: "u-1", role: "member" }]);
    renderSection();

    expect(await screen.findByRole("button", { name: /leave project/i })).toBeInTheDocument();
  });

  it("opens the edit dialog on click", async () => {
    getMyProjectPermissions.mockResolvedValue(["project:manage"]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole("button", { name: /edit project/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit project")).toBeInTheDocument();
  });

  it("opens the delete confirmation dialog on click", async () => {
    getMyProjectPermissions.mockResolvedValue(["project:manage"]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole("button", { name: /delete project/i }));

    expect(await screen.findByText("Delete API?")).toBeInTheDocument();
  });
});
