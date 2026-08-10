import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TaskService } from './task.service';
import { PG_POOL } from '../database/database.module';

describe('TaskService', () => {
  let service: TaskService;
  const query = jest.fn();

  const taskRow = {
    id: 't1',
    project_id: 'p1',
    title: 'Do the thing',
    description: null,
    status: 'todo',
    assignee_id: null,
    due_date: null,
    created_at: 't',
    updated_at: 't',
  };

  beforeEach(async () => {
    query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [TaskService, { provide: PG_POOL, useValue: { query } }],
    }).compile();

    service = module.get<TaskService>(TaskService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAllForProject', () => {
    it('scopes to the project and maps every row', async () => {
      query.mockResolvedValueOnce({ rows: [taskRow] });
      const result = await service.findAllForProject('p1');

      expect(query.mock.calls[0][1]).toEqual(['p1']);
      expect(result).toEqual([
        {
          id: 't1',
          projectId: 'p1',
          title: 'Do the thing',
          status: 'todo',
          createdAt: 't',
          updatedAt: 't',
        },
      ]);
    });
  });

  describe('createForProject', () => {
    it('defaults optional fields to null, letting SQL COALESCE status to "todo"', async () => {
      query.mockResolvedValueOnce({ rows: [taskRow] });
      await service.createForProject('p1', { title: 'Do the thing' });

      expect(query.mock.calls[0][1]).toEqual([
        'p1',
        'Do the thing',
        null,
        null,
        null,
        null,
      ]);
    });

    it('maps a missing project/assignee FK to NotFoundException', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('fk'), { code: '23503' }),
      );
      await expect(
        service.createForProject('missing', { title: 'X' }),
      ).rejects.toMatchObject({
        message: 'Project or assignee not found',
      });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when missing', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('short-circuits to findOne when no fields are provided', async () => {
      query.mockResolvedValueOnce({ rows: [taskRow] });
      await service.update('t1', {});
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][0]).toContain('SELECT * FROM tasks WHERE id');
    });

    it('maps camelCase dto fields to snake_case columns in the SET clause', async () => {
      query.mockResolvedValueOnce({
        rows: [{ ...taskRow, assignee_id: 'u1' }],
      });
      await service.update('t1', { assigneeId: 'u1' });

      expect(query.mock.calls[0][0]).toContain('SET assignee_id = $1');
      expect(query.mock.calls[0][1]).toEqual(['u1', 't1']);
    });

    it('maps a missing assignee FK on update to NotFoundException', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('fk'), { code: '23503' }),
      );
      await expect(
        service.update('t1', { assigneeId: 'missing-user' }),
      ).rejects.toMatchObject({
        message: 'Assignee not found',
      });
    });

    it('throws NotFoundException when the update matches no row', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.update('missing', { title: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('throws NotFoundException when nothing was deleted', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('resolves when a row was deleted', async () => {
      query.mockResolvedValueOnce({ rowCount: 1 });
      await expect(service.remove('t1')).resolves.toBeUndefined();
    });
  });
});
