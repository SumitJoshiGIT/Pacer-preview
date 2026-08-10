import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { OrgService } from './org.service';
import { PG_POOL } from '../database/database.module';

describe('OrgService', () => {
  let service: OrgService;
  const query = jest.fn();
  // create() runs a transaction via pool.connect(), not pool.query() directly
  // — everything else still goes through `query` above.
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
      providers: [OrgService, { provide: PG_POOL, useValue: { query, connect } }],
    }).compile();

    service = module.get<OrgService>(OrgService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    function mockOrgInsert(row: Record<string, unknown>) {
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('INSERT INTO orgs')) {
          return { rows: [row] };
        }
        return { rows: [] };
      });
    }

    it('derives a slug from the name, and adds the creator as an admin org_member in the same transaction', async () => {
      mockOrgInsert({ id: '1', name: 'Acme Corp!!', slug: 'acme-corp', created_at: 't', updated_at: 't' });

      await service.create({ name: 'Acme Corp!!' }, 'creator-1');

      const calls = clientQuery.mock.calls.map(([sql]) => sql);
      expect(calls[0]).toBe('BEGIN');
      expect(calls.at(-1)).toBe('COMMIT');

      const orgInsert = clientQuery.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO orgs'));
      expect(orgInsert[1]).toEqual(['Acme Corp!!', 'acme-corp']);

      const memberInsert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO org_members'));
      expect(memberInsert[1]).toEqual(['1', 'creator-1']);
      expect(memberInsert[0]).toContain("'admin'");

      expect(release).toHaveBeenCalledTimes(1);
    });

    it('uses an explicitly provided slug instead of deriving one', async () => {
      mockOrgInsert({ id: '1', name: 'Acme', slug: 'custom-slug', created_at: 't', updated_at: 't' });

      await service.create({ name: 'Acme', slug: 'custom-slug' }, 'creator-1');

      const orgInsert = clientQuery.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO orgs'));
      expect(orgInsert[1]).toEqual(['Acme', 'custom-slug']);
    });

    it('rolls back and maps a slug conflict to a ConflictException with the slug in the message', async () => {
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('INSERT INTO orgs')) {
          throw Object.assign(new Error('dup'), { code: '23505' });
        }
        return { rows: [] };
      });

      await expect(
        service.create({ name: 'Acme', slug: 'taken' }, 'creator-1'),
      ).rejects.toMatchObject({
        message: 'An organization with slug "taken" already exists',
      });

      expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
      expect(release).toHaveBeenCalledTimes(1);
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when no org matches', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('maps the row when found', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            id: '1',
            name: 'Acme',
            slug: 'acme',
            created_at: 't1',
            updated_at: 't2',
          },
        ],
      });
      await expect(service.findOne('1')).resolves.toEqual({
        id: '1',
        name: 'Acme',
        slug: 'acme',
        createdAt: 't1',
        updatedAt: 't2',
      });
    });
  });

  describe('update', () => {
    it('short-circuits to findOne (no UPDATE issued) when every field is omitted', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            id: '1',
            name: 'Acme',
            slug: 'acme',
            created_at: 't',
            updated_at: 't',
          },
        ],
      });

      await service.update('1', {});

      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][0]).toContain('SELECT * FROM orgs WHERE id');
    });

    it('updates only the provided fields and appends the id as the final placeholder', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            id: '1',
            name: 'New Name',
            slug: 'acme',
            created_at: 't',
            updated_at: 't',
          },
        ],
      });

      await service.update('1', { name: 'New Name' });

      const [sql, params] = query.mock.calls[0];
      expect(sql).toContain('SET name = $1, updated_at = now() WHERE id = $2');
      expect(params).toEqual(['New Name', '1']);
    });

    it('throws NotFoundException when the update matches no row', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.update('missing', { name: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('maps a slug conflict on update to ConflictException', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('dup'), { code: '23505' }),
      );
      await expect(
        service.update('1', { slug: 'taken' }),
      ).rejects.toMatchObject({
        message: 'An organization with slug "taken" already exists',
      });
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
      await expect(service.remove('1')).resolves.toBeUndefined();
    });
  });

  describe('members', () => {
    it('lists members mapped from rows', async () => {
      query.mockResolvedValueOnce({
        rows: [{ org_id: '1', user_id: 'u1', role: 'admin', joined_at: 't' }],
      });
      await expect(service.listMembers('1')).resolves.toEqual([
        { orgId: '1', userId: 'u1', role: 'admin', joinedAt: 't' },
      ]);
    });

    it('throws NotFoundException when updating a member that does not exist', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(
        service.updateMember('1', 'u1', { role: 'lead' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when removing a member that does not exist', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.removeMember('1', 'u1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
