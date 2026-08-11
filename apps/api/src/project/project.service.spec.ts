import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProjectService } from './project.service';
import { PG_POOL } from '../database/database.module';

describe('ProjectService', () => {
  let service: ProjectService;
  const query = jest.fn();
  // create() runs a transaction via pool.connect(), not pool.query()
  // directly — everything else still goes through `query` above.
  const clientQuery = jest.fn();
  const release = jest.fn();
  const connect = jest.fn(async () => ({ query: clientQuery, release }));

  beforeEach(async () => {
    query.mockReset();
    clientQuery.mockReset();
    release.mockReset();
    connect.mockReset();
    connect.mockImplementation(async () => ({ query: clientQuery, release }));
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProjectService, { provide: PG_POOL, useValue: { query, connect } }],
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    function mockProjectInsert(row: Record<string, unknown>) {
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('INSERT INTO projects')) {
          return { rows: [row] };
        }
        return { rows: [] };
      });
    }

    it('defaults description to null and status to null, sets owner_id, and adds the creator as an Owner project_member in the same transaction', async () => {
      mockProjectInsert({
        id: '1',
        org_id: 'org-1',
        name: 'Proj',
        description: null,
        status: 'draft',
        owner_id: 'creator-1',
        created_at: 't',
        updated_at: 't',
      });

      await service.create({ orgId: 'org-1', name: 'Proj' }, 'creator-1');

      const calls = clientQuery.mock.calls.map(([sql]) => sql);
      expect(calls[0]).toBe('BEGIN');
      expect(calls.at(-1)).toBe('COMMIT');

      const projectInsert = clientQuery.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO projects'));
      expect(projectInsert[1]).toEqual(['org-1', 'Proj', null, null, 'creator-1']);

      const memberInsert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO project_members'));
      expect(memberInsert[1]).toEqual(['1', 'creator-1']);
      expect(memberInsert[0]).toContain("'Owner'");

      expect(release).toHaveBeenCalledTimes(1);
    });

    it('rolls back and maps a missing org (FK violation) to NotFoundException', async () => {
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('INSERT INTO projects')) {
          throw Object.assign(new Error('fk'), { code: '23503' });
        }
        return { rows: [] };
      });

      await expect(
        service.create({ orgId: 'missing-org', name: 'Proj' }, 'creator-1'),
      ).rejects.toMatchObject({
        message: 'Organization not found',
      });

      expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
      expect(release).toHaveBeenCalledTimes(1);
    });
  });

  describe('leave', () => {
    it('deletes the caller\'s own project_members row', async () => {
      query.mockResolvedValueOnce({ rowCount: 1 });
      await service.leave('p-1', 'u-1');
      expect(query).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM project_members'), ['p-1', 'u-1']);
    });

    it('throws NotFoundException when the caller has no direct membership to leave', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.leave('p-1', 'u-1')).rejects.toThrow(NotFoundException);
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

    it('adds an ILIKE filter on name when search is provided, using $1', async () => {
      query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] });
      await service.findAll({ search: 'aether' });

      expect(query.mock.calls[0][0]).toContain('WHERE name ILIKE $1');
      expect(query.mock.calls[0][1]).toEqual(['%aether%', 20, 0]);
    });

    it('combines orgId and search with AND, in that order', async () => {
      query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] });
      await service.findAll({ orgId: 'org-1', search: 'aether' });

      expect(query.mock.calls[0][0]).toContain('WHERE org_id = $1 AND name ILIKE $2');
      expect(query.mock.calls[0][1]).toEqual(['org-1', '%aether%', 20, 0]);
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

  describe('listTeamGrantedMembers', () => {
    it('joins project_teams to team_members and maps rows', async () => {
      query.mockResolvedValueOnce({
        rows: [
          { user_id: 'u-1', team_id: 't-1', team_name: "Sumit's Team", role: 'Developer' },
          { user_id: 'u-2', team_id: 't-1', team_name: "Sumit's Team", role: 'Developer' },
        ],
      });

      const result = await service.listTeamGrantedMembers('p-1');

      expect(query.mock.calls[0][0]).toContain('JOIN team_members tm ON tm.team_id = pt.team_id');
      expect(query.mock.calls[0][0]).toContain('JOIN teams t ON t.id = pt.team_id');
      expect(query.mock.calls[0][1]).toEqual(['p-1']);
      expect(result).toEqual([
        { userId: 'u-1', teamId: 't-1', teamName: "Sumit's Team", role: 'Developer' },
        { userId: 'u-2', teamId: 't-1', teamName: "Sumit's Team", role: 'Developer' },
      ]);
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

    it('assigns a custom role_id after validating it is a project-scope role in the same org', async () => {
      query
        .mockResolvedValueOnce({ rows: [{ scope: 'project' }] }) // assertProjectScopeRole
        .mockResolvedValueOnce({
          rows: [{ project_id: 'p1', user_id: 'u1', role: 'Reviewer', role_id: 'role-9', added_at: 't' }],
        });

      const result = await service.updateMember('p1', 'u1', { role: 'Reviewer', roleId: 'role-9' });

      expect(query.mock.calls[0][0]).toContain('FROM roles');
      expect(query.mock.calls[1][0]).toContain('role_id');
      expect(result.roleId).toBe('role-9');
    });

    it("rejects a roleId that isn't project-scope", async () => {
      query.mockResolvedValueOnce({ rows: [{ scope: 'org' }] });
      await expect(
        service.updateMember('p1', 'u1', { role: 'Reviewer', roleId: 'role-9' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('explicitly clears a previously-assigned role_id when roleId is null', async () => {
      query.mockResolvedValueOnce({
        rows: [{ project_id: 'p1', user_id: 'u1', role: 'Reviewer', role_id: null, added_at: 't' }],
      });

      const result = await service.updateMember('p1', 'u1', { role: 'Reviewer', roleId: null });

      expect(query.mock.calls[0][0]).toContain('role_id');
      expect(query.mock.calls[0][1]).toContain(null);
      expect(result.roleId).toBeUndefined();
    });
  });

  describe('updateTeamGrant', () => {
    it('updates the free-text role', async () => {
      query.mockResolvedValueOnce({
        rows: [{ project_id: 'p1', team_id: 't1', role: 'Contributor', role_id: null, added_at: 't' }],
      });

      const result = await service.updateTeamGrant('p1', 't1', { role: 'Contributor' });

      expect(query.mock.calls[0][0]).toContain('UPDATE project_teams');
      expect(result.role).toBe('Contributor');
    });

    it('throws NotFoundException when the team has no grant on this project', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.updateTeamGrant('p1', 't1', { role: 'Contributor' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('assigns a custom role_id after validating it is a project-scope role in the same org', async () => {
      query
        .mockResolvedValueOnce({ rows: [{ scope: 'project' }] }) // assertProjectScopeRole
        .mockResolvedValueOnce({
          rows: [{ project_id: 'p1', team_id: 't1', role: 'Contributor', role_id: 'role-9', added_at: 't' }],
        });

      const result = await service.updateTeamGrant('p1', 't1', { role: 'Contributor', roleId: 'role-9' });

      expect(query.mock.calls[0][0]).toContain('FROM roles');
      expect(query.mock.calls[1][0]).toContain('role_id');
      expect(result.roleId).toBe('role-9');
    });

    it("rejects a roleId that isn't project-scope", async () => {
      query.mockResolvedValueOnce({ rows: [{ scope: 'team' }] });
      await expect(
        service.updateTeamGrant('p1', 't1', { role: 'Contributor', roleId: 'role-9' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('explicitly clears a previously-assigned role_id when roleId is null', async () => {
      query.mockResolvedValueOnce({
        rows: [{ project_id: 'p1', team_id: 't1', role: 'Contributor', role_id: null, added_at: 't' }],
      });

      const result = await service.updateTeamGrant('p1', 't1', { role: 'Contributor', roleId: null });

      expect(query.mock.calls[0][0]).toContain('role_id');
      expect(query.mock.calls[0][1]).toContain(null);
      expect(result.roleId).toBeUndefined();
    });
  });
});
