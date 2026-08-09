export type ProjectStatus = 'draft' | 'active' | 'archived';

export interface Project {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  ownerId?: string;
  createdAt?: string;
  updatedAt?: string;
}

// Distinct from OrgMember (../../org/interfaces/org.interface) — role here is
// a free-text, user-defined label, not the fixed org_role enum.
export interface ProjectMember {
  projectId: string;
  userId: string;
  role: string;
  addedAt?: string;
}
