import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { RoleService } from './role.service';
import { PG_POOL } from '../database/database.module';

describe('RoleService', () => {
  let service: RoleService;
  const query = jest.fn();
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
      providers: [RoleService, { provide: PG_POOL, useValue: { query, connect } }],
    }).compile();

    service = module.get<RoleService>(RoleService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  const roleRow = {
    id: 'role-1',
    org_id: 'org-1',
    scope: 'org',
    name: 'Custom',
    description: null,
    is_system: false,
    system_key: null,
    created_at: 't',
    updated_at: 't',
  };

  describe('ensureSystemRolesSeeded', () => {
    it('inserts admin/lead/developer with their permission bindings when none exist yet', async () => {
      query
        .mockResolvedValueOnce({ rows: [] }) // no existing system roles
        .mockResolvedValueOnce({ rowCount: 0 }) // ensurePermissionCatalogSeeded's upsert
        .mockResolvedValueOnce({ rows: [{ id: 'perm-1', key: 'org:members:read' }] }) // SELECT id, key FROM permissions — a key present in admin, lead, AND developer's grant sets
        .mockResolvedValueOnce({ rows: [{ ...roleRow, id: 'role-admin', is_system: true, system_key: 'admin' }] }) // INSERT admin role
        .mockResolvedValueOnce({}) // INSERT role_permissions for admin
        .mockResolvedValueOnce({ rows: [{ ...roleRow, id: 'role-lead', is_system: true, system_key: 'lead' }] }) // INSERT lead role
        .mockResolvedValueOnce({}) // INSERT role_permissions for lead
        .mockResolvedValueOnce({ rows: [{ ...roleRow, id: 'role-dev', is_system: true, system_key: 'developer' }] }) // INSERT developer role
        .mockResolvedValueOnce({}); // INSERT role_permissions for developer

      await service.ensureSystemRolesSeeded('org-1');

      const roleInserts = query.mock.calls.filter(([sql]) => typeof sql === 'string' && sql.includes('INSERT INTO roles'));
      expect(roleInserts).toHaveLength(3);
      expect(roleInserts[0][1]).toEqual(['org-1', 'Admin', 'admin']);
    });

    it('does nothing when all three system roles already exist', async () => {
      query.mockResolvedValueOnce({
        rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }],
      });

      await service.ensureSystemRolesSeeded('org-1');

      expect(query).toHaveBeenCalledTimes(1);
    });
  });

  describe('findAllForOrg', () => {
    it('seeds system roles then lists, optionally filtered by scope', async () => {
      query
        .mockResolvedValueOnce({ rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }] }) // seeded already
        .mockResolvedValueOnce({ rows: [roleRow] });

      const result = await service.findAllForOrg('org-1', 'org');

      expect(query.mock.calls[1][0]).toContain('AND scope = $2');
      expect(query.mock.calls[1][1]).toEqual(['org-1', 'org']);
      expect(result).toHaveLength(1);
    });
  });

  describe('create', () => {
    it('creates a custom role after ensuring system roles exist', async () => {
      query
        .mockResolvedValueOnce({ rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }] })
        .mockResolvedValueOnce({ rows: [roleRow] });

      const result = await service.create('org-1', { scope: 'org', name: 'Custom' });
      expect(result.name).toBe('Custom');
    });

    it('maps a duplicate name to ConflictException', async () => {
      query
        .mockResolvedValueOnce({ rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }] })
        .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));

      await expect(service.create('org-1', { scope: 'org', name: 'Admin' })).rejects.toThrow(ConflictException);
    });
  });

  describe('update / remove', () => {
    it('renames a custom role', async () => {
      query
        .mockResolvedValueOnce({ rows: [roleRow] }) // findOne
        .mockResolvedValueOnce({ rows: [{ ...roleRow, name: 'Support Lead' }] }); // UPDATE

      const result = await service.update('role-1', { name: 'Support Lead' });

      expect(query.mock.calls[1][0]).toContain('UPDATE roles');
      expect(result.name).toBe('Support Lead');
    });

    it('rejects updating a system role', async () => {
      query.mockResolvedValueOnce({ rows: [{ ...roleRow, is_system: true }] });
      await expect(service.update('role-1', { name: 'New name' })).rejects.toThrow(BadRequestException);
    });

    it('rejects deleting a system role', async () => {
      query.mockResolvedValueOnce({ rows: [{ ...roleRow, is_system: true }] });
      await expect(service.remove('role-1')).rejects.toThrow(BadRequestException);
    });

    it('rejects deleting a role currently assigned to a member or grant', async () => {
      query.mockResolvedValueOnce({ rows: [roleRow] }).mockResolvedValueOnce({ rowCount: 1 });
      await expect(service.remove('role-1')).rejects.toThrow(ConflictException);
    });

    it('deletes an unassigned custom role', async () => {
      query
        .mockResolvedValueOnce({ rows: [roleRow] })
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({ rowCount: 1 });
      await service.remove('role-1');
      expect(query.mock.calls[2][0]).toContain('DELETE FROM roles');
    });

    it('throws NotFoundException for a missing role', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('setRolePermissions', () => {
    it('rejects an unknown permission key', async () => {
      query.mockResolvedValueOnce({ rows: [roleRow] });
      await expect(service.setRolePermissions('role-1', ['not:a:real:permission'])).rejects.toThrow(
        BadRequestException,
      );
    });

    it("rejects a permission whose scope doesn't match the role's scope", async () => {
      query.mockResolvedValueOnce({ rows: [roleRow] }); // scope='org'
      await expect(service.setRolePermissions('role-1', ['project:read'])).rejects.toThrow(BadRequestException);
    });

    it('rejects changing a system role\'s permissions', async () => {
      query.mockResolvedValueOnce({ rows: [{ ...roleRow, is_system: true }] });
      await expect(service.setRolePermissions('role-1', ['org:members:read'])).rejects.toThrow(BadRequestException);
    });

    it('replaces the permission set inside a transaction', async () => {
      query
        .mockResolvedValueOnce({ rows: [roleRow] }) // findOne
        .mockResolvedValueOnce({ rowCount: 0 }); // ensurePermissionCatalogSeeded
      clientQuery.mockImplementation(async (sql: string) => {
        if (sql.startsWith('SELECT id, key FROM permissions')) {
          return { rows: [{ id: 'perm-1', key: 'org:members:read' }] };
        }
        return { rows: [] };
      });
      query.mockResolvedValueOnce({ rows: [{ key: 'org:members:read' }] }); // getRolePermissionKeys after commit

      const result = await service.setRolePermissions('role-1', ['org:members:read']);

      expect(clientQuery).toHaveBeenCalledWith('BEGIN');
      expect(clientQuery).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM role_permissions'), ['role-1']);
      expect(clientQuery).toHaveBeenCalledWith('COMMIT');
      expect(result).toEqual(['org:members:read']);
    });
  });

  describe('getEffectivePermissions', () => {
    it("unions the org role's permissions with a direct project role and any team-granted role", async () => {
      query
        .mockResolvedValueOnce({ rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }] }) // ensureSystemRolesSeeded no-op
        .mockResolvedValueOnce({ rows: [{ role: 'developer', role_id: null }] }) // org_members lookup
        .mockResolvedValueOnce({ rows: [{ id: 'role-dev' }] }) // resolveSystemRoleId
        .mockResolvedValueOnce({ rows: [{ key: 'project:read' }] }) // org role's permissions
        .mockResolvedValueOnce({ rows: [{ role_id: 'role-direct' }] }) // project_members direct role
        .mockResolvedValueOnce({ rows: [{ key: 'project:members:manage' }] }) // direct role's permissions
        .mockResolvedValueOnce({ rows: [{ role_id: 'role-team' }] }) // team grant
        .mockResolvedValueOnce({ rows: [{ key: 'project:teams:manage' }] }); // team role's permissions

      const result = await service.getEffectivePermissions('u1', { orgId: 'org-1', projectId: 'p-1' });

      expect(result).toEqual(new Set(['project:read', 'project:members:manage', 'project:teams:manage']));
    });

    it('returns an empty set for someone with no org membership at all', async () => {
      query
        .mockResolvedValueOnce({ rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }] })
        .mockResolvedValueOnce({ rows: [] }); // no org_members row

      const result = await service.getEffectivePermissions('stranger', { orgId: 'org-1' });
      expect(result.size).toBe(0);
    });

    it("unions a custom org role_id with the legacy role's permissions instead of overriding it — an admin assigned an empty-permission custom role keeps every admin permission", async () => {
      // Regression test: getEffectivePermissions used to resolve
      // `membership.role_id ?? resolveSystemRoleId(...)`, an either/or that let
      // assigning a custom role_id fully replace the legacy role's grants. An
      // admin who got assigned an empty-permission custom role was locked out
      // of their own org, including the Roles tab needed to undo it.
      query
        .mockResolvedValueOnce({ rows: [{ system_key: 'admin' }, { system_key: 'lead' }, { system_key: 'developer' }] }) // ensureSystemRolesSeeded no-op
        .mockResolvedValueOnce({ rows: [{ role: 'admin', role_id: 'role-empty-custom' }] }) // org_members lookup
        .mockResolvedValueOnce({ rows: [{ id: 'role-admin' }] }) // resolveSystemRoleId('admin')
        .mockResolvedValueOnce({ rows: [{ key: 'org:manage' }, { key: 'org:members:manage' }] }) // admin's permissions
        .mockResolvedValueOnce({ rows: [] }); // custom role-empty-custom's permissions: none

      const result = await service.getEffectivePermissions('u1', { orgId: 'org-1' });

      expect(result).toEqual(new Set(['org:manage', 'org:members:manage']));
    });
  });
});
