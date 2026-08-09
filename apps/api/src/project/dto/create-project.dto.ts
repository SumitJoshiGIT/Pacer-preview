import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import type { ProjectStatus } from '../interfaces/project.interface';

const PROJECT_STATUSES: ProjectStatus[] = ['draft', 'active', 'archived'];

export class CreateProjectDto {
  @IsString()
  @IsNotEmpty()
  orgId: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(PROJECT_STATUSES)
  status?: ProjectStatus;
}
