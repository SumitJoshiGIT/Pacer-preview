import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProjectService } from './project.service';
import { PG_POOL } from '../database/database.module';

describe('ProjectService', () => {
  let service: ProjectService;
  const query = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProjectService, { provide: PG_POOL, useValue: { query } }],
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('defaults description to null and status to null (COALESCE handles the draft default in SQL)', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            id: '1',
            org_id: 'org-1',
            name: 'Proj',
            description: null,
            status: 'draft',
            owner_id: null,
            created_at: 't',
            updated_at: 't',
          },
        ],
      });

      await service.create({ orgId: 'org-1', name: 'Proj' });

      const [, params] = query.mock.calls[0];
      expect(params).toEqual(['org-1', 'Proj', null, null]);
    });

    it('maps a missing org (FK violation) to NotFoundException', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('fk'), { code: '23503' }),
      );
      await expect(
        service.create({ orgId: 'missing-org', name: 'Proj' }),
      ).rejects.toMatchObject({
        message: 'Organization not found',
      });
    });
  });

  describe('findAll', () => {
    it('has no WHERE clause when orgId is not provided', async () => {
      query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] });
      await service.findAll({});
      expect(query.mock.calls[0][0]).not.toContain('WHERE');
    });

    it('filters by org_id when provided, using $1', async () => {
      query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] });
      await service.findAll({ orgId: 'org-1' });

      expect(query.mock.calls[0][0]).toContain('WHERE org_id = $1');
      expect(query.mock.calls[0][1]).toEqual(['org-1', 20, 0]);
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
      query.mockResolvedValueOnce({
        rows: [
          {
            id: '1',
            org_id: 'org-1',
            name: 'Proj',
            description: null,
            status: 'draft',
            owner_id: null,
            created_at: 't',
            updated_at: 't',
          },
        ],
      });
      await service.update('1', {});
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][0]).toContain(
        'SELECT * FROM projects WHERE id',
      );
    });

    it('throws NotFoundException when the update matches nothing', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.update('missing', { name: 'X' })).rejects.toThrow(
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
  });

  describe('updateMember / removeMember', () => {
    it('throws NotFoundException when updating a member that does not exist', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(
        service.updateMember('p1', 'u1', { role: 'lead' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when removing a member that does not exist', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.removeMember('p1', 'u1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
