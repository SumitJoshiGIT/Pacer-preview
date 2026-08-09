import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { buildSetClause } from '../database/build-set-clause';
import { PG_POOL } from '../database/database.module';
import { throwOnPgWriteError } from '../database/pg-errors';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { Task } from './interfaces/task.interface';

interface TaskRow {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: Task['status'];
  assignee_id: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description ?? undefined,
    status: row.status,
    assigneeId: row.assignee_id ?? undefined,
    dueDate: row.due_date ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

@Injectable()
export class TaskService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async findAllForProject(projectId: string): Promise<Task[]> {
    const result = await this.pool.query<TaskRow>(
      `SELECT * FROM tasks WHERE project_id = $1 ORDER BY created_at DESC`,
      [projectId],
    );
    return result.rows.map(mapTaskRow);
  }

  async createForProject(projectId: string, dto: CreateTaskDto): Promise<Task> {
    try {
      const result = await this.pool.query<TaskRow>(
        `INSERT INTO tasks (project_id, title, description, status, assignee_id, due_date)
         VALUES ($1, $2, $3, COALESCE($4, 'todo'), $5, $6) RETURNING *`,
        [projectId, dto.title, dto.description ?? null, dto.status ?? null, dto.assigneeId ?? null, dto.dueDate ?? null],
      );
      return mapTaskRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, { missingRef: 'Project or assignee not found' });
    }
  }

  async findOne(taskId: string): Promise<Task> {
    const result = await this.pool.query<TaskRow>(`SELECT * FROM tasks WHERE id = $1`, [taskId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Task not found');
    }
    return mapTaskRow(result.rows[0]);
  }

  async update(taskId: string, dto: UpdateTaskDto): Promise<Task> {
    const { setSql, values } = buildSetClause({
      title: dto.title,
      description: dto.description,
      status: dto.status,
      assignee_id: dto.assigneeId,
      due_date: dto.dueDate,
    });
    if (!setSql) {
      return this.findOne(taskId);
    }

    let result: { rows: TaskRow[] };
    try {
      result = await this.pool.query<TaskRow>(
        `UPDATE tasks SET ${setSql}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`,
        [...values, taskId],
      );
    } catch (err) {
      throwOnPgWriteError(err, { missingRef: 'Assignee not found' });
    }

    if (result.rows.length === 0) {
      throw new NotFoundException('Task not found');
    }
    return mapTaskRow(result.rows[0]);
  }

  async remove(taskId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM tasks WHERE id = $1 RETURNING id`, [taskId]);
    if (result.rowCount === 0) {
      throw new NotFoundException('Task not found');
    }
  }
}
