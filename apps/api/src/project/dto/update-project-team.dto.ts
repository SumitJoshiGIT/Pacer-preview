import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateProjectTeamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;

  // Optional: assign a project-scope custom role from the org's role
  // catalog to this team grant — three states (omitted/id/null), same as
  // UpdateProjectMemberDto.roleId.
  @IsOptional()
  @IsString()
  roleId?: string | null;
}
