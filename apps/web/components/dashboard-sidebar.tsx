"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Building2, CreditCard, FileText, FolderGit2, Inbox, LayoutGrid, Settings, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

// Only "Overview", "Projects", "Organizations", "Inbox", and "Settings"
// have real pages behind them right now — the rest are shown disabled
// rather than omitted, so the intended IA (design-strategy.md: Overview /
// Projects / Reports / Team & Roles / Billing / Settings) is visible ahead
// of the pages actually existing, without shipping dead links. Team
// management itself is real (per-org, via each org's own detail page's
// Teams tab) — "Team & Roles" here would be a redundant global page on top
// of that, not a missing one, so it stays a placeholder.
const NAV_ITEMS: { label: string; href: string | null; icon: LucideIcon }[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutGrid },
  { label: "Projects", href: "/dashboard/projects", icon: FolderGit2 },
  { label: "Organizations", href: "/dashboard/organizations", icon: Building2 },
  { label: "Inbox", href: "/dashboard/inbox", icon: Inbox },
  { label: "Reports", href: null, icon: FileText },
  { label: "Team & Roles", href: null, icon: Users },
  { label: "Billing", href: null, icon: CreditCard },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

// Below this width the sidebar collapses to the icon rail on its own, on
// top of (not instead of) the manual toggle. matchMedia only fires on
// threshold crossings, not on every resize tick, so this won't fight a
// manual toggle made while already inside a width bucket.
const NARROW_VIEWPORT_QUERY = "(max-width: 1024px)";

function useAutoCollapseOnNarrowViewport() {
  const { setOpen } = useSidebar();

  useEffect(() => {
    const mql = window.matchMedia(NARROW_VIEWPORT_QUERY);
    const applyFor = (matches: boolean) => setOpen(!matches);
    applyFor(mql.matches);
    const onChange = (event: MediaQueryListEvent) => applyFor(event.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [setOpen]);
}

export function DashboardSidebar() {
  const pathname = usePathname();
  useAutoCollapseOnNarrowViewport();

  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;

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
