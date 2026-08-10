import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateProjectInvitationDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  // Free text, not an enum — same reasoning as project_members.role: project
  // roles are user-defined labels, not a fixed permission set. No org
  // membership required of userId here — inviting someone outside the org
  // to a single project directly is exactly what this endpoint is for.
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;
}
