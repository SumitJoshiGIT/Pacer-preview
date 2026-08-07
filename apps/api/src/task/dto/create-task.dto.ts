import { TaskStatus } from '../interfaces/task.interface';

export class CreateTaskDto {
  title: string;
  description?: string;
  status?: TaskStatus;
  assigneeId?: string;
  dueDate?: string;
}
