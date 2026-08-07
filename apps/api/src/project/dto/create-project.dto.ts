import { ProjectStatus } from '../interfaces/project.interface';

export class CreateProjectDto {
  name: string;
  description?: string;
  status?: ProjectStatus;
}
