import { applyDecorators, SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../user/interfaces/user.interface';

export const ORG_ROLES_KEY = 'orgRoles';
export const ORG_ROLE_SOURCE_KEY = 'orgRoleSource';

/** How OrgRolesGuard resolves which org a route targets. */
export type OrgRoleSource =
  | 'org' // request.params.orgId directly
  | 'project' // request.params.projectId -> look up projects.org_id
  | 'team' // request.params.teamId -> look up teams.org_id
  | 'body'; // request.body.orgId (only POST /projects, which has no :orgId/:projectId param yet)

/**
 * Gates a route to callers who are an org_members row with one of `roles`
 * for the org resolved via `source`. Read (GET) endpoints deliberately
 * don't use this — only mutating routes are gated, matching the scope
 * agreed for this pass. Must be combined with JwtAuthGuard (before this one
 * in @UseGuards(), so request.user is already populated) since
 * OrgRolesGuard reads the caller's id off the request, not the token.
 */
export function RequireOrgRole(roles: UserRole[], source: OrgRoleSource = 'org') {
  return applyDecorators(SetMetadata(ORG_ROLES_KEY, roles), SetMetadata(ORG_ROLE_SOURCE_KEY, source));
}
