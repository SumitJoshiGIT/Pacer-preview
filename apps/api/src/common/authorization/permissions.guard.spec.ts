import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';

// Same fix as org-roles.guard.spec.ts: permissions.guard.ts imports
// requireUserId from jwt-auth.guard.ts, which imports
// better-auth.instance.ts — an ESM-only package Jest's default CJS
// transform can't parse.
jest.mock('../../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks',
}));

import { PermissionsGuard } from './permissions.guard';
import { REQUIRE_PERMISSION_KEY, REQUIRE_PERMISSION_SOURCE_KEY, type PermissionSource } from './permissions.decorator';

function buildContext(params: Record<string, string>, body?: unknown): ExecutionContext {
  const request = { params, body, user: { sub: 'caller-1' } };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  const query = jest.fn();
  const getEffectivePermissions = jest.fn();
  let reflectorGet: jest.Mock;
  let guard: PermissionsGuard;

  beforeEach(() => {
    query.mockReset();
    getEffectivePermissions.mockReset();
    reflectorGet = jest.fn();
    const reflector = { get: reflectorGet } as unknown as { get: typeof reflectorGet };
    const roleService = { getEffectivePermissions } as unknown as { getEffectivePermissions: typeof getEffectivePermissions };
    guard = new PermissionsGuard(reflector as never, { query } as never, roleService as never);
  });

  function mockMetadata(permission: string | undefined, source?: PermissionSource) {
    reflectorGet.mockImplementation((key: string) => {
      if (key === REQUIRE_PERMISSION_KEY) return permission;
      if (key === REQUIRE_PERMISSION_SOURCE_KEY) return source;
      return undefined;
    });
  }

  it('allows the request through untouched when the route carries no @RequirePermission metadata', async () => {
    mockMetadata(undefined);
    await expect(guard.canActivate(buildContext({ orgId: 'org-1' }))).resolves.toBe(true);
    expect(getEffectivePermissions).not.toHaveBeenCalled();
  });

  describe("source: 'org' (default)", () => {
    it('allows when the effective permission set includes the required key', async () => {
      mockMetadata('org:members:manage');
      getEffectivePermissions.mockResolvedValueOnce(new Set(['org:members:manage', 'org:members:read']));

      await expect(guard.canActivate(buildContext({ orgId: 'org-1' }))).resolves.toBe(true);
      expect(getEffectivePermissions).toHaveBeenCalledWith('caller-1', { orgId: 'org-1', projectId: undefined });
    });

    it('rejects with ForbiddenException when the permission is missing', async () => {
      mockMetadata('org:billing:manage');
      getEffectivePermissions.mockResolvedValueOnce(new Set(['org:members:read']));
      await expect(guard.canActivate(buildContext({ orgId: 'org-1' }))).rejects.toThrow(ForbiddenException);
    });
  });

  describe("source: 'project'", () => {
    it("resolves the org via the project's org_id and passes both orgId and projectId through", async () => {
      mockMetadata('project:members:manage', 'project');
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-9' }] });
      getEffectivePermissions.mockResolvedValueOnce(new Set(['project:members:manage']));

      await expect(guard.canActivate(buildContext({ projectId: 'proj-1' }))).resolves.toBe(true);
      expect(query.mock.calls[0][0]).toContain('FROM projects');
      expect(getEffectivePermissions).toHaveBeenCalledWith('caller-1', { orgId: 'org-9', projectId: 'proj-1' });
    });

    it('throws NotFoundException when the project does not exist', async () => {
      mockMetadata('project:read', 'project');
      query.mockResolvedValueOnce({ rows: [] });
      await expect(guard.canActivate(buildContext({ projectId: 'missing' }))).rejects.toThrow(NotFoundException);
      expect(getEffectivePermissions).not.toHaveBeenCalled();
    });
  });

  describe("source: 'team'", () => {
    it("resolves the org via the team's org_id, no projectId", async () => {
      mockMetadata('team:manage', 'team');
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-9' }] });
      getEffectivePermissions.mockResolvedValueOnce(new Set(['team:manage']));

      await expect(guard.canActivate(buildContext({ teamId: 'team-1' }))).resolves.toBe(true);
      expect(query.mock.calls[0][0]).toContain('FROM teams');
      expect(getEffectivePermissions).toHaveBeenCalledWith('caller-1', { orgId: 'org-9', projectId: undefined });
    });

    it('throws NotFoundException when the team does not exist', async () => {
      mockMetadata('team:manage', 'team');
      query.mockResolvedValueOnce({ rows: [] });
      await expect(guard.canActivate(buildContext({ teamId: 'missing' }))).rejects.toThrow(NotFoundException);
    });
  });

  describe("source: 'body'", () => {
    it('resolves the org from request.body.orgId (POST /projects, which has no :orgId param)', async () => {
      mockMetadata('project:create', 'body');
      getEffectivePermissions.mockResolvedValueOnce(new Set(['project:create']));

      await expect(
        guard.canActivate(buildContext({}, { orgId: 'org-5', name: 'New Project' })),
      ).resolves.toBe(true);
      expect(getEffectivePermissions).toHaveBeenCalledWith('caller-1', { orgId: 'org-5', projectId: undefined });
    });

    it('throws NotFoundException when the body has no orgId', async () => {
      mockMetadata('project:create', 'body');
      await expect(guard.canActivate(buildContext({}, { name: 'New Project' }))).rejects.toThrow(NotFoundException);
      expect(getEffectivePermissions).not.toHaveBeenCalled();
    });
  });
});
