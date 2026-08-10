export interface Team {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

// No role field, unlike OrgMember/ProjectMember — a team's project-facing
// role comes from ProjectTeam (project/interfaces/project.interface.ts)
// below, uniform across every member of that team, not per-member here.
export interface TeamMember {
  teamId: string;
  userId: string;
  addedAt?: string;
}
