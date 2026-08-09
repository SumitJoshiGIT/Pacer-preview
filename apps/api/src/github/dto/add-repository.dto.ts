import { IsNotEmpty, IsString } from 'class-validator';

export class AddRepositoryDto {
  @IsString()
  @IsNotEmpty()
  githubRepoId: string;

  @IsString()
  @IsNotEmpty()
  fullName: string;

  @IsString()
  @IsNotEmpty()
  installationId: string;
}
