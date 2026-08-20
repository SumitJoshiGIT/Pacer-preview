"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  CreditCard,
  FileText,
  FolderGit2,
  GitBranch,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  MessageCircle,
  Settings,
  TrendingUp,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { getUnreadCount, notificationKeys } from "@/lib/notifications-api";

// "Overview", "Projects", "Organizations", "Inbox", "Team & Roles", and
// "Settings" have real pages behind them — "Reports" and "Billing" are
// shown disabled rather than omitted, so the intended IA (design-strategy.md:
// Overview / Projects / Reports / Team & Roles / Billing / Settings) is
// visible ahead of those two pages actually existing, without shipping
// dead links.
const NAV_ITEMS: { label: string; href: string | null; icon: LucideIcon }[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutGrid },
  { label: "Projects", href: "/dashboard/projects", icon: FolderGit2 },
  { label: "Organizations", href: "/dashboard/organizations", icon: Building2 },
  { label: "Inbox", href: "/dashboard/inbox", icon: Inbox },
  { label: "Reports", href: null, icon: FileText },
  { label: "Team & Roles", href: "/dashboard/team-roles", icon: Users },
  { label: "Billing", href: null, icon: CreditCard },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

// Matches Supabase's own pattern: opening a project re-purposes the
// sidebar into that project's own navigation (real routes, not tab state —
// see project-shell.tsx) instead of showing the global nav the whole time.
const PROJECT_ROUTE_PATTERN = /^\/dashboard\/projects\/([^/]+)/;

function projectNavItems(projectId: string): { label: string; href: string; icon: LucideIcon }[] {
  const base = `/dashboard/projects/${projectId}`;
  return [
    { label: "Dashboard", href: base, icon: LayoutDashboard },
    { label: "Chat", href: `${base}/chat`, icon: MessageCircle },
    { label: "Graph", href: `${base}/graph`, icon: GitBranch },
    { label: "Insights", href: `${base}/insights`, icon: TrendingUp },
    { label: "Analytics", href: `${base}/analytics`, icon: BarChart3 },
    { label: "Settings", href: `${base}/settings`, icon: Settings },
  ];
}

// Below this width the sidebar collapses to the icon rail on its own, on
// top of (not instead of) the manual toggle. matchMedia only fires on
// threshold crossings, not on every resize tick, so this won't fight a
// manual toggle made while already inside a width bucket.
const NARROW_VIEWPORT_QUERY = "(max-width: 1024px)";

function useAutoCollapseOnNarrowViewport() {
  const { setOpen } = useSidebar();
  // SidebarProvider's setOpen depends on `open` internally, so its identity
  // changes on every toggle — a real one, not a manual mistake here to
  // "fix" by memoizing setOpen differently, since that's shadcn's vendored
  // sidebar.tsx. Reading it through a ref instead of the effect's own
  // dependency array is what actually breaks the loop this caused: without
  // the ref, this effect depended on [setOpen] and therefore re-ran on
  // every single toggle (open changes -> setOpen's identity changes ->
  // this effect re-fires -> immediately reapplies the viewport's state),
  // silently overwriting every manual toggle at desktop width the instant
  // it happened. The sidebar toggle button looked completely broken
  // because of it — confirmed live, data-state never left "expanded"
  // regardless of click, JS .click(), or the Ctrl+B shortcut.
  const setOpenRef = useRef(setOpen);
  setOpenRef.current = setOpen;

  useEffect(() => {
    const mql = window.matchMedia(NARROW_VIEWPORT_QUERY);
    const applyFor = (matches: boolean) => setOpenRef.current(!matches);
    applyFor(mql.matches);
    const onChange = (event: MediaQueryListEvent) => applyFor(event.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
}

export function DashboardSidebar() {
  const pathname = usePathname();
  useAutoCollapseOnNarrowViewport();
  // Same query NotificationBell reads — already kept live by
  // useRealtimeSync's SSE push, so this dot updates itself the moment a new
  // notification lands, with no polling of its own.
  const unreadQuery = useQuery({ queryKey: notificationKeys.unreadCount, queryFn: getUnreadCount });
  const hasUnread = (unreadQuery.data ?? 0) > 0;

  const projectId = PROJECT_ROUTE_PATTERN.exec(pathname)?.[1];

  if (projectId) {
    const items = projectNavItems(projectId);
    return (
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip="Back to projects">
                <Link href="/dashboard/projects">
                  <ArrowLeft />
                  <span>Back to projects</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  return (
                    <SidebarMenuItem key={item.label}>
                      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                        <Link href={item.href}>
                          <Icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
    );
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const showDot = item.label === "Inbox" && hasUnread;

                if (!item.href) {
                  return (
                    <SidebarMenuItem key={item.label}>
                      <SidebarMenuButton disabled tooltip={item.label}>
                        <Icon />
                        <span className="flex-1">{item.label}</span>
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground/40 group-data-[collapsible=icon]:hidden">
                          Soon
                        </span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                }

                const isActive = pathname === item.href;
                return (
                  <SidebarMenuItem key={item.label}>
                    <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                      <Link href={item.href}>
                        <span className="relative inline-flex">
                          <Icon />
                          {showDot && (
                            <span
                              aria-label="Unread notifications"
                              className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary"
                            />
                          )}
                        </span>
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
