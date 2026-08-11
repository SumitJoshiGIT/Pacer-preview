import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";

const { listOrgs, createOrg, updateOrg, deleteOrg } = vi.hoisted(() => ({
  listOrgs: vi.fn(),
  createOrg: vi.fn(),
  updateOrg: vi.fn(),
  deleteOrg: vi.fn(),
}));
vi.mock("@/lib/orgs-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/orgs-api")>("@/lib/orgs-api");
  return { ...actual, listOrgs, createOrg, updateOrg, deleteOrg };
});

import { OrganizationsSection } from "./organizations-section";

const org = { id: "org-1", name: "Acme", slug: "acme", createdAt: "2026-01-15T00:00:00.000Z" };

function renderSection() {
  return render(<OrganizationsSection />, { wrapper: createQueryWrapper() });
}

describe("OrganizationsSection", () => {
  beforeEach(() => {
    listOrgs.mockReset();
    createOrg.mockReset();
    updateOrg.mockReset();
    deleteOrg.mockReset();
  });

  it("lists orgs returned by the query and shows the total count", async () => {
    listOrgs.mockResolvedValue({ items: [org], page: 1, limit: 20, total: 1 });
    renderSection();

    expect(await screen.findByText("Acme")).toBeInTheDocument();
    expect(screen.getByText("1 organization")).toBeInTheDocument();
  });

  it("creates an org through the dialog and refreshes the list", async () => {
    listOrgs.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    createOrg.mockResolvedValue({ ...org, id: "org-2", name: "New Org", slug: "new-org" });
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("No organizations yet.");
    await user.click(screen.getByRole("button", { name: /new organization/i }));
    await user.type(screen.getByLabelText("Name"), "New Org");

    listOrgs.mockResolvedValue({ items: [{ ...org, id: "org-2", name: "New Org", slug: "new-org" }], page: 1, limit: 20, total: 1 });
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(createOrg).toHaveBeenCalledWith({ name: "New Org", slug: undefined }));
    expect(await screen.findByText("New Org")).toBeInTheDocument();
  });

  it("shows the create-dialog error message when creation fails", async () => {
    listOrgs.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    createOrg.mockRejectedValue(new Error("slug already taken"));
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("No organizations yet.");
    await user.click(screen.getByRole("button", { name: /new organization/i }));
    await user.type(screen.getByLabelText("Name"), "Dup");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("opens the edit dialog pre-filled and updates the org on submit", async () => {
    listOrgs.mockResolvedValue({ items: [org], page: 1, limit: 20, total: 1 });
    updateOrg.mockResolvedValue({ ...org, name: "Acme Renamed" });
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("Acme");
    await user.click(screen.getByRole("button", { name: "Edit Acme" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Acme");

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Acme Renamed");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateOrg).toHaveBeenCalledWith("org-1", { name: "Acme Renamed", slug: "acme" }),
    );
  });

  it("deletes an org after confirming in the alert dialog", async () => {
    listOrgs.mockResolvedValue({ items: [org], page: 1, limit: 20, total: 1 });
    deleteOrg.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("Acme");
    await user.click(screen.getByRole("button", { name: "Delete Acme" }));
    expect(screen.getByText("Delete Acme?")).toBeInTheDocument();

    listOrgs.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteOrg).toHaveBeenCalledWith("org-1"));
  });

  it("searches orgs by name, debounced", async () => {
    listOrgs.mockResolvedValue({ items: [org], page: 1, limit: 20, total: 1 });
    const user = userEvent.setup();
    renderSection();
    await screen.findByText("Acme");
    listOrgs.mockClear();

    await user.type(screen.getByPlaceholderText("Search organizations..."), "acme");

    await waitFor(() =>
      expect(listOrgs).toHaveBeenCalledWith(expect.objectContaining({ search: "acme", page: 1 })),
    );
  });

  it("shows the query's error state with a working retry button", async () => {
    listOrgs.mockRejectedValueOnce(new Error("network down"));
    const user = userEvent.setup();
    renderSection();

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();

    listOrgs.mockResolvedValue({ items: [org], page: 1, limit: 20, total: 1 });
    await user.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });
});
