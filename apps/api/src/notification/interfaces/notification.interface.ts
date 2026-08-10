export type NotificationType = 'info' | 'invitation';

// Populated only on 'invitation'-type notifications (findAll's LEFT JOIN to
// invitations) — lets the inbox render Accept/Decline inline, and reflect
// the invitation's current status, without a second fetch per row.
export interface NotificationInvitationSummary {
  id: string;
  scope: 'org' | 'project';
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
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
