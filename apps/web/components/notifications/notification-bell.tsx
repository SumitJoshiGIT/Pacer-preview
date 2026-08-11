"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { getUnreadCount, notificationKeys } from "@/lib/notifications-api";
import { NotificationList } from "./notification-list";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  // Real-time push via SSE (useRealtimeSync, mounted once at the dashboard
  // root — see RealtimeSyncProvider) invalidates this query the moment a
  // new notification lands. The poll below stays on as a fallback for now
  // (belt-and-suspenders during initial rollout), not the primary delivery
  // mechanism anymore.
  const unreadQuery = useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: getUnreadCount,
    refetchInterval: 60_000,
  });
  const count = unreadQuery.data ?? 0;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative" aria-label="Notifications">
          <Bell className="size-4" />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Inbox</SheetTitle>
          <SheetDescription>
            <Link href="/dashboard/inbox" onClick={() => setOpen(false)} className="hover:underline">
              View all
            </Link>
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto">
          <NotificationList />
        </div>
      </SheetContent>
    </Sheet>
  );
}
