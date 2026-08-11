import { IsIn, IsOptional, IsString } from 'class-validator';
import type { UserRole } from '../../user/interfaces/user.interface';
import { ORG_ROLES } from './org-role.constants';

export class UpdateOrgMemberDto {
  @IsIn(ORG_ROLES)
  role: UserRole;

  // Optional: assign a custom (non-built-in) role from this org's role
  // catalog, layered on top of `role` above rather than replacing it —
  // `role` still gets set (must be one of the 3 legacy values) so anything
  // that only ever reads the legacy enum keeps working; `roleId`, when
  // present, is unioned with `role`'s permissions by PermissionsGuard, not
  // a replacement for them — assigning an empty-permission custom role can
  // never revoke what the legacy enum role already grants.
  // Three states: omitted (leave whatever's assigned untouched), a role id
  // (assign/replace it), or explicit `null` (clear it — switching back to
  // a plain built-in role must actively drop a stale custom assignment,
  // not just leave it in place granting permissions nothing in the UI
  // shows anymore). See RoleService.getEffectivePermissions and
  // OrgService.updateMember's use of buildSetClause, which treats
  // undefined/null/string differently on purpose.
  @IsOptional()
  @IsString()
  roleId?: string | null;
}
