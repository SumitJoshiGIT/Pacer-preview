"use client";

import type { ReactNode } from "react";
import { useRealtimeSync } from "@/lib/use-realtime-sync";

/**
 * Pure passthrough — its only job is calling useRealtimeSync() once at the
 * dashboard root so every page shares the one SSE connection, rather than
 * each interested component (NotificationBell, DashboardSidebar's unread
 * dot, ...) opening its own. See use-realtime-sync.ts.
 */
export function RealtimeSyncProvider({ children }: { children: ReactNode }) {
  useRealtimeSync();
  return <>{children}</>;
}
