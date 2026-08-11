import { applyDecorators, SetMetadata } from '@nestjs/common';

export const REQUIRE_PERMISSION_KEY = 'requirePermission';
export const REQUIRE_PERMISSION_SOURCE_KEY = 'requirePermissionSource';

/** How PermissionsGuard resolves which org (and, for 'project', which project) a route targets. Same shape as org-roles.decorator.ts's OrgRoleSource — kept as a separate type since this guard also threads a projectId through, which the old one never needed to. */
export type PermissionSource =
  | 'org' // request.params.orgId directly
  | 'project' // request.params.projectId -> look up projects.org_id, and keep projectId itself for project-scope resolution
  | 'team' // request.params.teamId -> look up teams.org_id
  | 'body'; // request.body.orgId (only POST /projects, which has no :orgId/:projectId param yet)

/**
 * Gates a route to callers whose effective permission set (RoleService.
 * getEffectivePermissions — union of org role + direct project role + any
 * team-granted role) includes `permission`. Replaces org-roles.decorator.ts's
 * @RequireOrgRole: same opt-in-per-route shape (PermissionsGuard no-ops when
 * this metadata is absent), but checks a specific capability instead of a
 * hardcoded role-name allow-list. See docs/architecture/access-and-inheritance.md.
 */
export function RequirePermission(permission: string, source: PermissionSource = 'org') {
  return applyDecorators(SetMetadata(REQUIRE_PERMISSION_KEY, permission), SetMetadata(REQUIRE_PERMISSION_SOURCE_KEY, source));
}
