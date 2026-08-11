// role.controller.ts imports JwtAuthGuard from jwt-auth.guard.ts, which
// imports better-auth.instance.ts — an ESM-only package Jest's default CJS
// transform can't parse. Same fix as org-roles.guard.spec.ts /
// permissions.guard.spec.ts: mock the module (only jwksUrl is actually
// needed from it) before importing the real controller.
jest.mock('../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks',
}));

import { OrgRolesController, PermissionsController } from './role.controller';
import { REQUIRE_PERMISSION_KEY, REQUIRE_PERMISSION_SOURCE_KEY } from '../common/authorization/permissions.decorator';

// PermissionsGuard is data-driven off @RequirePermission's metadata, not
// hand-checked per route — so a copy-paste mistake (wrong permission key,
// forgetting the decorator) wouldn't be caught by any RoleService test.
// These two things are what actually matter for a controller this thin:
// each handler delegates to the right service call with the right args,
// and carries the permission key/source the route is supposed to require.

describe('OrgRolesController', () => {
  const roleService = {
    findAllForOrg: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    getRolePermissionKeys: jest.fn(),
    setRolePermissions: jest.fn(),
  };
  let controller: OrgRolesController;

  beforeEach(() => {
    Object.values(roleService).forEach((fn) => fn.mockReset());
    controller = new OrgRolesController(roleService as never);
  });

  function permissionOf(handler: (...args: never[]) => unknown) {
    return {
      key: Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler),
      source: Reflect.getMetadata(REQUIRE_PERMISSION_SOURCE_KEY, handler),
    };
  }

  it('findAll requires org:roles:read and delegates with the optional scope query', () => {
    expect(permissionOf(controller.findAll)).toEqual({ key: 'org:roles:read', source: 'org' });
    controller.findAll('org-1', 'project');
    expect(roleService.findAllForOrg).toHaveBeenCalledWith('org-1', 'project');
  });

  it('create requires org:roles:manage and delegates', () => {
    expect(permissionOf(controller.create)).toEqual({ key: 'org:roles:manage', source: 'org' });
    const dto = { scope: 'org' as const, name: 'Support' };
    controller.create('org-1', dto);
    expect(roleService.create).toHaveBeenCalledWith('org-1', dto);
  });

  it('update requires org:roles:manage and delegates', () => {
    expect(permissionOf(controller.update)).toEqual({ key: 'org:roles:manage', source: 'org' });
    const dto = { name: 'Renamed' };
    controller.update('role-1', dto);
    expect(roleService.update).toHaveBeenCalledWith('role-1', dto);
  });

  it('remove requires org:roles:manage and delegates', () => {
    expect(permissionOf(controller.remove)).toEqual({ key: 'org:roles:manage', source: 'org' });
    controller.remove('role-1');
    expect(roleService.remove).toHaveBeenCalledWith('role-1');
  });

  it('getPermissions requires org:roles:read and delegates', () => {
    expect(permissionOf(controller.getPermissions)).toEqual({ key: 'org:roles:read', source: 'org' });
    controller.getPermissions('role-1');
    expect(roleService.getRolePermissionKeys).toHaveBeenCalledWith('role-1');
  });

  it('setPermissions requires org:roles:manage and delegates', () => {
    expect(permissionOf(controller.setPermissions)).toEqual({ key: 'org:roles:manage', source: 'org' });
    const dto = { permissionKeys: ['org:members:read'] };
    controller.setPermissions('role-1', dto);
    expect(roleService.setRolePermissions).toHaveBeenCalledWith('role-1', dto.permissionKeys);
  });
});

describe('PermissionsController', () => {
  it('list delegates to RoleService.listPermissions with no permission gate (global catalog, auth-only)', () => {
    const roleService = { listPermissions: jest.fn() };
    const controller = new PermissionsController(roleService as never);

    expect(Reflect.getMetadata(REQUIRE_PERMISSION_KEY, controller.list)).toBeUndefined();
    controller.list();
    expect(roleService.listPermissions).toHaveBeenCalled();
  });
});
