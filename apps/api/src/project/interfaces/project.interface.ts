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
  roleId?: string;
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
  roleId?: string;
  addedAt?: string;
}

// One row per (user, team) — project_teams resolved down to the individual
// people who inherit each grant via team_members. A person on two granted
// teams appears twice, with each team's role: not something to silently
// collapse (see docs/architecture/access-and-inheritance.md). This is what
// ProjectTeam above deliberately doesn't do on its own (it's grant-level,
// team_id + role, not people) — see ProjectService.listTeamGrantedMembers.
export interface ProjectTeamMember {
  userId: string;
  teamId: string;
  teamName: string;
  role: string;
}
