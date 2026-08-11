"use client";

import { useEffect } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { apiFetch } from "./api-client";
import { notificationKeys } from "./notifications-api";
import { orgMemberKeys } from "./org-members-api";
import { invitationKeys } from "./invitations-api";
import { teamKeys } from "./teams-api";
import { roleKeys } from "./roles-api";
import { projectMemberKeys } from "./project-members-api";
import { projectTeamKeys, projectTeamMemberKeys } from "./project-teams-api";
import { parseSseStream } from "./sse-client";

const INITIAL_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

interface DomainEvent {
  table: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  orgId: string | null;
  projectId?: string | null;
}

// Which query keys a given table's domain event affects — kept as one
// explicit map rather than "invalidate everything for this orgId/projectId"
// so an event only ever triggers the refetches it could actually have
// changed. Extend this when a new table gets a
// notify_org_scoped_change/notify_invitation_change/
// notify_project_scoped_change trigger (infra/postgres/init.sql) — the
// trigger and this map are the two halves of wiring a table into real-time
// sync, matching the same org/project/team/invitation surface
// permission-catalog.ts already scopes RBAC to.
function queryKeysFor(event: DomainEvent): QueryKey[] {
  switch (event.table) {
    case "org_members":
      return event.orgId ? [orgMemberKeys.list(event.orgId)] : [];
    case "teams":
      return event.orgId ? [teamKeys.list(event.orgId)] : [];
    case "roles":
      return event.orgId ? [roleKeys.list(event.orgId)] : [];
    case "invitations": {
      const keys: QueryKey[] = [];
      if (event.orgId) keys.push(invitationKeys.byOrg(event.orgId));
      if (event.projectId) keys.push(invitationKeys.byProject(event.projectId));
      return keys;
    }
    case "project_members":
      return event.projectId ? [projectMemberKeys.list(event.projectId)] : [];
    case "project_teams":
      // A team grant's role also changes who effectively has access, same
      // as ProjectTeamDialog's own invalidateGrants does locally — both the
      // grant list and its resolved-members view need to refetch.
      return event.projectId
        ? [projectTeamKeys.list(event.projectId), projectTeamMemberKeys.list(event.projectId)]
        : [];
    default:
      return [];
  }
}

function invalidateForNotification(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
  void queryClient.invalidateQueries({ queryKey: notificationKeys.list });
}

function invalidateForDomainEvent(queryClient: QueryClient, event: DomainEvent): void {
  for (const queryKey of queryKeysFor(event)) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * Opens one persistent connection to `GET /notifications/stream` — despite
 * the URL, it's this app's one real-time channel, not a notifications-only
 * one: 'notification' events mean a new row landed in this user's inbox;
 * 'domain' events mean an org/project's membership, teams, roles, or
 * invitations changed and might affect whatever this tab currently has
 * open (see NotificationController.stream / DomainEventsStreamService on
 * the API side). Both are signals to refetch, not the data itself — every
 * (re)connect *also* triggers a full reconciliation invalidate, which is
 * what makes a dropped connection (sleep, network blip, server restart)
 * harmless: nothing here is trusted to have delivered every event, only to
 * eventually notice something changed and go check.
 *
 * Mounted once, near the dashboard root (see RealtimeSyncProvider) — not
 * per-component — so every page shares the one connection instead of each
 * opening its own.
 */
export function useRealtimeSync(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;

    async function connect(): Promise<void> {
      if (cancelled) return;
      controller = new AbortController();
      try {
        const res = await apiFetch("/api/v1/notifications/stream", { signal: controller.signal });
        if (!res.ok || !res.body) throw new Error(`realtime stream failed: ${res.status}`);

        attempt = 0;
        // A fresh connection is itself a reason to reconcile — covers
        // anything that changed while disconnected, including the very
        // first connect on page load. Domain events have no equivalent
        // "refetch everything" fallback (there's no single list to
        // refresh), so this is notification-only; any org/project data
        // still gets its normal fresh fetch whenever that page next mounts.
        invalidateForNotification(queryClient);

        for await (const frame of parseSseStream(res.body)) {
          if (cancelled) return;
          if (frame.event === "notification") invalidateForNotification(queryClient);
          else if (frame.event === "domain") invalidateForDomainEvent(queryClient, JSON.parse(frame.data));
          // 'ping' frames need no handling — their only job is keeping the
          // connection from looking idle to an intermediate proxy.
        }
      } catch {
        // Network error, non-ok response, aborted on unmount, or the stream
        // simply ended — all handled identically below: back off and retry
        // (unmount is distinguished by the `cancelled` check, not by why
        // the catch fired).
      }

      if (cancelled) return;
      const delay = Math.min(INITIAL_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
      // Jittered so a shared blip (e.g. an API deploy) doesn't reconnect
      // every open tab in lockstep.
      const jitteredDelay = delay * (0.5 + Math.random() * 0.5);
      attempt += 1;
      retryTimer = setTimeout(() => void connect(), jitteredDelay);
    }

    void connect();

    return () => {
      cancelled = true;
      controller?.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [queryClient]);
}
