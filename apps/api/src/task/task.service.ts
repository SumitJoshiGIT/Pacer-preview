import { Injectable, NotImplementedException } from '@nestjs/common';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { Task } from './interfaces/task.interface';

@Injectable()
export class TaskService {
  findAllForProject(_projectId: string): Promise<Task[]> {
    throw new NotImplementedException();
  }

  createForProject(_projectId: string, _dto: CreateTaskDto): Promise<Task> {
    throw new NotImplementedException();
  }

  findOne(_taskId: string): Promise<Task> {
    throw new NotImplementedException();
  }

  update(_taskId: string, _dto: UpdateTaskDto): Promise<Task> {
    throw new NotImplementedException();
  }

  remove(_taskId: string): Promise<void> {
    throw new NotImplementedException();
  }
}
