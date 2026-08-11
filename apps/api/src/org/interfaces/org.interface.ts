import { UserRole } from '../../user/interfaces/user.interface';

export interface Org {
  id: string;
  name: string;
  slug: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrgMember {
  userId: string;
  orgId: string;
  role: UserRole;
  roleId?: string;
  joinedAt?: string;
}
