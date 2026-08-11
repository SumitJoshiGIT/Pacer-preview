import type { ReactNode } from "react";
import { DashboardSidebar } from "../../components/dashboard-sidebar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { RealtimeSyncProvider } from "@/components/realtime-sync-provider";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";

// "Inverted L-shape" per design-strategy.md: the root layout's top bar
// (logo + UserMenu) plus this persistent sidebar form the authenticated
// app's chrome; only this subtree gets it, the marketing site (/, /login,
// /signup) stays plain top-nav-only.
//
// SidebarProvider's wrapper carries min-h-svh, and SidebarInset stretches to
// match it — that's what gives every page under here a real height floor
// instead of the old bare `<div className="flex">`, which had none: pages
// only "filled the screen" before when their own content happened to be
// tall enough to overflow.
//
// RealtimeSyncProvider wraps the whole subtree (not just NotificationBell)
// so the one SSE connection stays open regardless of which dashboard page
// is mounted — see use-realtime-sync.ts.
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <RealtimeSyncProvider>
      <SidebarProvider>
        <DashboardSidebar />
        <SidebarInset>
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <div className="flex-1" />
            <NotificationBell />
          </div>
          <div className="flex-1">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </RealtimeSyncProvider>
  );
}
