import { apiFetch, throwIfNotOk } from "./api-client";
import type { InvitationScope, InvitationStatus } from "./invitations-api";

export type NotificationType = "info" | "invitation";

// Present only on type='invitation' rows (findAll's LEFT JOIN to
// invitations server-side) — lets the inbox render Accept/Decline inline,
// reflecting the invitation's current status, without a second fetch.
export interface NotificationInvitationSummary {
  id: string;
  scope: InvitationScope;
  status: InvitationStatus;
  orgId: string;
  projectId?: string;
  role: string;
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt?: string;
  invitation?: NotificationInvitationSummary;
}

export const notificationKeys = {
  all: ["notifications"] as const,
  list: ["notifications", "list"] as const,
  unreadCount: ["notifications", "unread-count"] as const,
};

export async function listNotifications(): Promise<Notification[]> {
  const res = await apiFetch("/api/v1/notifications");
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Notification[] };
  return body.data;
}

export async function getUnreadCount(): Promise<number> {
  const res = await apiFetch("/api/v1/notifications/unread-count");
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: { count: number } };
  return body.data.count;
}

export async function markNotificationRead(id: string): Promise<Notification> {
  const res = await apiFetch(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Notification };
  return body.data;
}
