import { Module } from '@nestjs/common';
import { ProjectTasksController } from './project-tasks.controller';
import { TaskController } from './task.controller';
import { TaskService } from './task.service';

@Module({
  controllers: [ProjectTasksController, TaskController],
  providers: [TaskService],
  exports: [TaskService],
})
export class TaskModule {}
