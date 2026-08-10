export type InvitationScope = 'org' | 'project';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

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
  respondedAt?: string;
}
