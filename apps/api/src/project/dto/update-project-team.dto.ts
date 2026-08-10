import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateProjectTeamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;
}
