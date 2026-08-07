import { ProjectStatus } from '../interfaces/project.interface';

export class UpdateProjectDto {
  name?: string;
  description?: string;
  status?: ProjectStatus;
}
