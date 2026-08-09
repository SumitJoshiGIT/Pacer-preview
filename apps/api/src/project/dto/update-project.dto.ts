import { IsIn, IsOptional, IsString } from 'class-validator';
import type { ProjectStatus } from '../interfaces/project.interface';

const PROJECT_STATUSES: ProjectStatus[] = ['draft', 'active', 'archived'];

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(PROJECT_STATUSES)
  status?: ProjectStatus;
}
