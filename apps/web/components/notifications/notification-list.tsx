"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import { acceptInvitation, declineInvitation } from "@/lib/invitations-api";
import {
  listNotifications,
  markNotificationRead,
  notificationKeys,
  type Notification,
  type NotificationInvitationSummary,
} from "@/lib/notifications-api";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

function formatDate(value?: string): string {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Shared between the top-bar Sheet (notification-bell.tsx) and the full
 * /dashboard/inbox page — same list, same actions, different surrounding
 * chrome. 'invitation'-type rows render Accept/Decline inline using the
 * nested invitation summary findAll's LEFT JOIN already provides, no
 * second fetch. Clicking a plain 'info' row marks it read.
 */
export function NotificationList() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: notificationKeys.list, queryFn: listNotifications });
  const notifications = query.data ?? [];

  function invalidate() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: notificationKeys.list }),
      queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount }),
    ]);
  }

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => invalidate(),
  });

  const acceptMutation = useMutation({
    mutationFn: (id: string) => acceptInvitation(id),
    onSuccess: () => invalidate(),
  });

  const declineMutation = useMutation({
    mutationFn: (id: string) => declineInvitation(id),
    onSuccess: () => invalidate(),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-2 p-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-14 w-full animate-pulse rounded bg-muted" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return <p className="p-4 text-sm text-destructive">{toErrorMessage(query.error)}</p>;
  }

  if (notifications.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">You're all caught up.</p>;
  }

  return (
    <ul className="divide-y divide-border">
      {notifications.map((notification) => (
        <NotificationRow
          key={notification.id}
          notification={notification}
          onMarkRead={() => markReadMutation.mutate(notification.id)}
          onAccept={(id) => acceptMutation.mutate(id)}
          onDecline={(id) => declineMutation.mutate(id)}
          isResponding={acceptMutation.isPending || declineMutation.isPending}
        />
      ))}
    </ul>
  );
}

function NotificationRow({
  notification,
  onMarkRead,
  onAccept,
  onDecline,
  isResponding,
}: {
  notification: Notification;
  onMarkRead: () => void;
  onAccept: (invitationId: string) => void;
  onDecline: (invitationId: string) => void;
  isResponding: boolean;
}) {
  const clickable = !notification.read && notification.type === "info";
  return (
    <li
      className={`space-y-2 px-4 py-3 ${notification.read ? "" : "bg-accent/40"} ${clickable ? "cursor-pointer" : ""}`}
      onClick={clickable ? onMarkRead : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{notification.title}</p>
          <p className="text-sm text-muted-foreground">{notification.message}</p>
        </div>
        {!notification.read && <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />}
      </div>
      {notification.createdAt && <p className="text-xs text-muted-foreground">{formatDate(notification.createdAt)}</p>}

      {notification.type === "invitation" && notification.invitation && (
        <InvitationActions
          invitation={notification.invitation}
          onAccept={() => onAccept(notification.invitation!.id)}
          onDecline={() => onDecline(notification.invitation!.id)}
          isResponding={isResponding}
        />
      )}
    </li>
  );
}

function InvitationActions({
  invitation,
  onAccept,
  onDecline,
  isResponding,
}: {
  invitation: NotificationInvitationSummary;
  onAccept: () => void;
  onDecline: () => void;
  isResponding: boolean;
}) {
  if (invitation.status !== "pending") {
    return (
      <Badge variant="outline" className="capitalize">
        {invitation.status}
      </Badge>
    );
  }
  return (
    <div className="flex gap-2" onClick={(event) => event.stopPropagation()}>
      <Button size="sm" disabled={isResponding} onClick={onAccept}>
        Accept
      </Button>
      <Button size="sm" variant="outline" disabled={isResponding} onClick={onDecline}>
        Decline
      </Button>
    </div>
  );
}
