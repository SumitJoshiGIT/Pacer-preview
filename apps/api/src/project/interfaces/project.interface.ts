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

// Grants an entire team one role on a project — every member of teamId
// inherits it. Kept as a separate list from ProjectMember above, never
// flattened together: the UI shows "Teams" and "Members" as two distinct
// sections so it's always clear whether access came from a team grant or a
// direct/individual invite.
export interface ProjectTeam {
  projectId: string;
  teamId: string;
  role: string;
  addedAt?: string;
}
