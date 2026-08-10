import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DashboardSidebar } from "./dashboard-sidebar";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/dashboard") }));
vi.mock("next/navigation", () => ({ usePathname }));

function renderSidebar() {
  return render(
    <TooltipProvider>
      <SidebarProvider>
        <DashboardSidebar />
      </SidebarProvider>
    </TooltipProvider>,
  );
}

describe("DashboardSidebar", () => {
  it("renders every nav item's label", () => {
    renderSidebar();
    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Projects")).toBeInTheDocument();
    expect(screen.getByText("Organizations")).toBeInTheDocument();
    expect(screen.getByText("Inbox")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("links Inbox to its href", () => {
    renderSidebar();
    expect(screen.getByRole("link", { name: /inbox/i })).toHaveAttribute("href", "/dashboard/inbox");
  });

  it("marks not-yet-built nav items as disabled with a 'Soon' badge", () => {
    renderSidebar();
    expect(screen.getByText("Reports").closest("button")).toBeDisabled();
    expect(screen.getAllByText("Soon").length).toBeGreaterThan(0);
  });

  it("links real nav items to their href", () => {
    renderSidebar();
    expect(screen.getByRole("link", { name: /projects/i })).toHaveAttribute("href", "/dashboard/projects");
  });

  it("marks the current route's item active via aria-current styling hook", () => {
    usePathname.mockReturnValue("/dashboard/projects");
    renderSidebar();
    const projectsButton = screen.getByRole("link", { name: /projects/i }).closest("[data-active]");
    expect(projectsButton).toHaveAttribute("data-active", "true");
  });
});
