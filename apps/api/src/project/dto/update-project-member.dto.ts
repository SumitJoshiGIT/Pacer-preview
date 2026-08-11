import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateProjectMemberDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;

  // Optional: assign a project-scope custom role from the org's role
  // catalog, layered on top of the free-text `role` above rather than
  // replacing it. Three states — omitted/id/null — same as
  // UpdateOrgMemberDto.roleId: null explicitly clears a stale assignment
  // rather than leaving it in place. See RoleService.getEffectivePermissions.
  @IsOptional()
  @IsString()
  roleId?: string | null;
}
