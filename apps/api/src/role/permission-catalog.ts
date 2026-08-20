import type { Permission, RoleScope } from './interfaces/role.interface';

/**
 * The fixed, global permission catalog. Not org-configurable — only which
 * roles hold which of these is. Seeded idempotently into the `permissions`
 * table (INSERT ... ON CONFLICT (key) DO NOTHING) by
 * RoleService.ensurePermissionCatalogSeeded, not written here directly;
 * this array is the single source of truth for what exists.
 *
 * Scoped to exactly the resources that already had OrgRolesGuard checks
 * before this system existed (orgs, projects, teams, invitations) — tasks/
 * files/reports/github/retrieval never had a role concept at all, and
 * giving them one is a separate, larger scope expansion than "make
 * projects/orgs/teams RBAC-controlled."
 */
export const PERMISSION_CATALOG: Permission[] = [
  // org scope
  { key: 'org:read', scope: 'org', description: 'View organization details' },
  { key: 'org:manage', scope: 'org', description: 'Rename or delete the organization' },
  { key: 'org:members:read', scope: 'org', description: 'View organization members' },
  {
    key: 'org:members:manage',
    scope: 'org',
    description: 'Invite, remove, or change the role of organization members',
  },
  { key: 'org:invitations:revoke', scope: 'org', description: 'Revoke a pending organization invitation' },
  { key: 'org:teams:read', scope: 'org', description: 'View teams and their rosters' },
  { key: 'org:teams:manage', scope: 'org', description: 'Create, edit, or delete teams, and manage team rosters' },
  { key: 'org:roles:read', scope: 'org', description: 'View custom roles and their permissions' },
  {
    key: 'org:roles:manage',
    scope: 'org',
    description: 'Create, edit, or delete custom roles and assign permissions to them',
  },
  { key: 'org:billing:read', scope: 'org', description: 'View subscription and billing status' },
  { key: 'org:billing:manage', scope: 'org', description: 'Change plan or payment method' },
  { key: 'org:ai:read', scope: 'org', description: 'View the organization’s configured AI model provider' },
  { key: 'org:ai:manage', scope: 'org', description: 'Configure the organization’s AI model provider and credentials' },
  { key: 'project:create', scope: 'org', description: 'Create a new project within the organization' },

  // project scope
  { key: 'project:read', scope: 'project', description: 'View project details' },
  { key: 'project:manage', scope: 'project', description: 'Rename, change status, or delete the project' },
  { key: 'project:members:read', scope: 'project', description: 'View project members' },
  {
    key: 'project:members:manage',
    scope: 'project',
    description: 'Invite, remove, or change the role of project members',
  },
  { key: 'project:invitations:revoke', scope: 'project', description: 'Revoke a pending project invitation' },
  { key: 'project:teams:read', scope: 'project', description: 'View which teams have access to the project' },
  {
    key: 'project:teams:manage',
    scope: 'project',
    description: 'Grant, update, or revoke a team’s access to the project',
  },

  // team scope
  { key: 'team:read', scope: 'team', description: 'View team details' },
  { key: 'team:manage', scope: 'team', description: 'Rename or delete the team' },
  { key: 'team:members:read', scope: 'team', description: 'View team roster' },
  { key: 'team:members:manage', scope: 'team', description: 'Add or remove team members' },
];

export const PERMISSION_KEYS = new Set(PERMISSION_CATALOG.map((p) => p.key));

export function permissionScope(key: string): RoleScope | undefined {
  return PERMISSION_CATALOG.find((p) => p.key === key)?.scope;
}

/**
 * What each built-in (is_system) role grants, keyed by system_key. Spelled
 * out explicitly per role rather than derived by filtering the catalog
 * ("everything except X") — a typo in an exclusion list silently
 * over-grants; an explicit list is wrong in an obviously reviewable way.
 *
 * admin: everything. lead: everything except the three org-governance
 * permissions (renaming/deleting the org itself, billing changes, and
 * managing the role catalog) — day-to-day people/project/team management,
 * not account-level control. developer: read-only across every scope,
 * excluding billing entirely (least-privilege default, not just "no
 * writes").
 */
export const SYSTEM_ROLE_PERMISSIONS: Record<'admin' | 'lead' | 'developer', string[]> = {
  admin: PERMISSION_CATALOG.map((p) => p.key),
  lead: PERMISSION_CATALOG.filter(
    (p) => !['org:manage', 'org:billing:manage', 'org:roles:manage'].includes(p.key),
  ).map((p) => p.key),
  developer: [
    'org:read',
    'org:members:read',
    'org:teams:read',
    'org:roles:read',
    'project:read',
    'project:members:read',
    'project:teams:read',
    'team:read',
    'team:members:read',
  ],
};
