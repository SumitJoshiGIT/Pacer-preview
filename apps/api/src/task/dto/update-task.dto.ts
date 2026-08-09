import { IsDateString, IsIn, IsOptional, IsString } from 'class-validator';
import type { TaskStatus } from '../interfaces/task.interface';

const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'done'];

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  @IsOptional()
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}
