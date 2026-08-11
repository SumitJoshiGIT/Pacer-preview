export type InvitationScope = 'org' | 'project';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';

export interface Invitation {
  id: string;
  scope: InvitationScope;
  orgId: string;
  projectId?: string;
  invitedUserId: string;
  invitedByUserId: string;
  role: string;
  status: InvitationStatus;
  createdAt?: string;
  expiresAt?: string;
  respondedAt?: string;
}
