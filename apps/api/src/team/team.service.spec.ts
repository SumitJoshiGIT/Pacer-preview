import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TeamService } from './team.service';
import { PG_POOL } from '../database/database.module';

describe('TeamService', () => {
  let service: TeamService;
  const query = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [TeamService, { provide: PG_POOL, useValue: { query } }],
    }).compile();

    service = module.get<TeamService>(TeamService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('inserts and maps the returned row', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 't1', org_id: 'org-1', name: 'Backend', description: null, created_at: 't', updated_at: 't' }],
      });

      const result = await service.create('org-1', { name: 'Backend' });

      expect(query.mock.calls[0][1]).toEqual(['org-1', 'Backend', null]);
      expect(result).toEqual({ id: 't1', orgId: 'org-1', name: 'Backend', description: undefined, createdAt: 't', updatedAt: 't' });
    });

    it('maps a duplicate (org_id, name) to ConflictException', async () => {
      query.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));
      await expect(service.create('org-1', { name: 'Backend' })).rejects.toMatchObject({
        message: 'A team named "Backend" already exists in this organization',
      });
    });
  });

  describe('findOne / findAllForOrg', () => {
    it('throws NotFoundException when no team matches', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
    });

    it('lists teams for an org', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 't1', org_id: 'org-1', name: 'Backend', description: null, created_at: 't', updated_at: 't' }],
      });
      await expect(service.findAllForOrg('org-1')).resolves.toEqual([
        { id: 't1', orgId: 'org-1', name: 'Backend', description: undefined, createdAt: 't', updatedAt: 't' },
      ]);
    });
  });

  describe('addMember', () => {
    const teamRow = { id: 't1', org_id: 'org-1', name: 'Backend', description: null, created_at: 't', updated_at: 't' };

    it("rejects when the user is not a member of the team's org", async () => {
      query.mockResolvedValueOnce({ rows: [teamRow] }); // findOne
      query.mockResolvedValueOnce({ rowCount: 0 }); // org_members check

      await expect(service.addMember('t1', { userId: 'u1' })).rejects.toThrow(
        "User is not a member of this team's organization",
      );
      expect(query).toHaveBeenCalledTimes(2);
    });

    it('inserts the member when they belong to the org', async () => {
      query.mockResolvedValueOnce({ rows: [teamRow] });
      query.mockResolvedValueOnce({ rowCount: 1 });
      query.mockResolvedValueOnce({ rows: [{ team_id: 't1', user_id: 'u1', added_at: 't' }] });

      await expect(service.addMember('t1', { userId: 'u1' })).resolves.toEqual({
        teamId: 't1',
        userId: 'u1',
        addedAt: 't',
      });
    });

    it('maps a duplicate member insert to ConflictException', async () => {
      query.mockResolvedValueOnce({ rows: [teamRow] });
      query.mockResolvedValueOnce({ rowCount: 1 });
      query.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));

      await expect(service.addMember('t1', { userId: 'u1' })).rejects.toMatchObject({
        message: 'User is already a member of this team',
      });
    });
  });

  describe('removeMember', () => {
    it('throws NotFoundException when the member does not exist', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.removeMember('t1', 'u1')).rejects.toThrow(NotFoundException);
    });

    it('resolves when the member was removed', async () => {
      query.mockResolvedValueOnce({ rowCount: 1 });
      await expect(service.removeMember('t1', 'u1')).resolves.toBeUndefined();
    });
  });
});
