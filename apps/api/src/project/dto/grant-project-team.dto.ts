import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class GrantProjectTeamDto {
  @IsString()
  @IsNotEmpty()
  teamId: string;

  // Free text, not an enum — same reasoning as AddProjectMemberDto.role:
  // project-facing roles are user-defined labels, not a fixed permission set.
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;
}
