import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DashboardSidebar } from "./dashboard-sidebar";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/dashboard") }));
vi.mock("next/navigation", () => ({ usePathname }));

const { getUnreadCount } = vi.hoisted(() => ({ getUnreadCount: vi.fn() }));
vi.mock("@/lib/notifications-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/notifications-api")>("@/lib/notifications-api");
  return { ...actual, getUnreadCount };
});

function renderSidebar() {
  const Wrapper = createQueryWrapper();
  return render(
    <Wrapper>
      <TooltipProvider>
        <SidebarProvider>
          <DashboardSidebar />
        </SidebarProvider>
      </TooltipProvider>
    </Wrapper>,
  );
}

// Mirrors how app/dashboard/layout.tsx actually composes these two —
// SidebarTrigger lives in the layout, not inside DashboardSidebar itself —
// needed for the manual-toggle regression test below, which specifically
// exercises the trigger button's effect on DashboardSidebar's own
// auto-collapse hook.
function renderSidebarWithTrigger() {
  const Wrapper = createQueryWrapper();
  return render(
    <Wrapper>
      <TooltipProvider>
        <SidebarProvider>
          <DashboardSidebar />
          <SidebarTrigger />
        </SidebarProvider>
      </TooltipProvider>
    </Wrapper>,
  );
}

describe("DashboardSidebar", () => {
  beforeEach(() => {
    getUnreadCount.mockReset();
    getUnreadCount.mockResolvedValue(0);
  });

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

  describe("manual toggle", () => {
    // Regression test for a real bug found in live testing: at desktop
    // width, clicking the sidebar toggle did nothing — data-state never
    // left "expanded". Root cause: SidebarProvider's setOpen callback
    // depends on `open` internally, so its identity changes on every
    // toggle; useAutoCollapseOnNarrowViewport's effect used to depend on
    // [setOpen], so it re-ran on every single toggle too, immediately
    // re-applying the (unchanged) viewport's desktop state and silently
    // reverting the click. vitest.setup.ts's global matchMedia stub always
    // returns matches:false, i.e. desktop-width for both this hook's
    // 1024px query and useIsMobile's 767px query — exactly the width this
    // bug required to reproduce.
    it("collapses the sidebar on click and does not immediately revert it", async () => {
      const user = userEvent.setup();
      renderSidebarWithTrigger();

      const sidebar = document.querySelector('[data-slot="sidebar"]')!;
      expect(sidebar).toHaveAttribute("data-state", "expanded");

      await user.click(screen.getByRole("button", { name: "Toggle Sidebar" }));

      await waitFor(() => expect(sidebar).toHaveAttribute("data-state", "collapsed"));
      // The bug reverted it asynchronously (a re-fired effect), not
      // synchronously — give it a tick and confirm it actually stuck.
      await new Promise((r) => setTimeout(r, 50));
      expect(sidebar).toHaveAttribute("data-state", "collapsed");
    });
  });

  describe("inside a project route", () => {
    it("swaps the global nav for the project's own nav items, with a back link", () => {
      usePathname.mockReturnValue("/dashboard/projects/proj-1/graph");
      renderSidebar();

      expect(screen.getByRole("link", { name: /back to projects/i })).toHaveAttribute("href", "/dashboard/projects");
      expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard/projects/proj-1");
      expect(screen.getByRole("link", { name: "Chat" })).toHaveAttribute("href", "/dashboard/projects/proj-1/chat");
      expect(screen.getByRole("link", { name: "Graph" })).toHaveAttribute("href", "/dashboard/projects/proj-1/graph");
      expect(screen.getByRole("link", { name: "Insights" })).toHaveAttribute("href", "/dashboard/projects/proj-1/insights");
      expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute("href", "/dashboard/projects/proj-1/analytics");
      expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/dashboard/projects/proj-1/settings");
      expect(screen.queryByText("Overview")).not.toBeInTheDocument();
      expect(screen.queryByText("Organizations")).not.toBeInTheDocument();
    });

    it("marks the current project tab active", () => {
      usePathname.mockReturnValue("/dashboard/projects/proj-1/graph");
      renderSidebar();

      const graphLink = screen.getByRole("link", { name: "Graph" }).closest("[data-active]");
      expect(graphLink).toHaveAttribute("data-active", "true");
    });

    it("does not treat the bare projects list route as a project route", () => {
      usePathname.mockReturnValue("/dashboard/projects");
      renderSidebar();

      expect(screen.getByText("Overview")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /back to projects/i })).not.toBeInTheDocument();
    });
  });

  describe("Inbox unread dot", () => {
    it("shows no dot when there are no unread notifications", async () => {
      getUnreadCount.mockResolvedValue(0);
      renderSidebar();

      await waitFor(() => expect(getUnreadCount).toHaveBeenCalled());
      expect(screen.queryByLabelText("Unread notifications")).not.toBeInTheDocument();
    });

    it("shows a dot on the Inbox item when there are unread notifications", async () => {
      getUnreadCount.mockResolvedValue(2);
      renderSidebar();

      expect(await screen.findByLabelText("Unread notifications")).toBeInTheDocument();
    });

    it("does not put the dot on any other nav item", async () => {
      getUnreadCount.mockResolvedValue(2);
      renderSidebar();

      const dot = await screen.findByLabelText("Unread notifications");
      const inboxLink = screen.getByRole("link", { name: /inbox/i });
      expect(inboxLink).toContainElement(dot);
    });
  });
});
