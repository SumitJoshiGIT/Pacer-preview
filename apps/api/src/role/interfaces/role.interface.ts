export type RoleScope = 'org' | 'project' | 'team';

export interface Role {
  id: string;
  orgId: string;
  scope: RoleScope;
  name: string;
  description?: string;
  isSystem: boolean;
  systemKey?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Permission {
  key: string;
  scope: RoleScope;
  description: string;
}
