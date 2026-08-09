import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateProjectMemberDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role: string;
}
