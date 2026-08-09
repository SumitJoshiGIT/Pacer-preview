import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class AddProjectMemberDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  // Free text, not an enum: project roles are user-defined labels, not a
  // fixed permission set like org membership's role.
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;
}
