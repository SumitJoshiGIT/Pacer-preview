import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';

// org-roles.guard.ts imports requireUserId from jwt-auth.guard.ts, which
// imports better-auth.instance.ts — an ESM-only package Jest's default CJS
// transform can't parse. Same fix as jwt-auth.guard.spec.ts: mock the
// module (only jwksUrl is actually needed from it) before importing the
// real guard, rather than letting the real import chain run.
jest.mock('../../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks',
}));

import { OrgRolesGuard } from './org-roles.guard';
import { ORG_ROLES_KEY, ORG_ROLE_SOURCE_KEY, type OrgRoleSource } from './org-roles.decorator';

function buildContext(params: Record<string, string>, body?: unknown): ExecutionContext {
  const request = { params, body, user: { sub: 'caller-1' } };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
  } as unknown as ExecutionContext;
}

describe('OrgRolesGuard', () => {
  const query = jest.fn();
  let reflectorGet: jest.Mock;
  let guard: OrgRolesGuard;

  beforeEach(() => {
    query.mockReset();
    reflectorGet = jest.fn();
    const reflector = { get: reflectorGet } as unknown as { get: typeof reflectorGet };
    guard = new OrgRolesGuard(reflector as never, { query } as never);
  });

  function mockMetadata(roles: string[] | undefined, source?: OrgRoleSource) {
    reflectorGet.mockImplementation((key: string) => {
      if (key === ORG_ROLES_KEY) return roles;
      if (key === ORG_ROLE_SOURCE_KEY) return source;
      return undefined;
    });
  }

  it('allows the request through untouched when the route carries no @RequireOrgRole metadata', async () => {
    mockMetadata(undefined);
    const context = buildContext({ orgId: 'org-1' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(query).not.toHaveBeenCalled();
  });

  describe("source: 'org' (default)", () => {
    it('allows when the caller is an org_member with an allowed role', async () => {
      mockMetadata(['admin', 'lead']);
      query.mockResolvedValueOnce({ rows: [{ role: 'lead' }] });
      const context = buildContext({ orgId: 'org-1' });

      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(query.mock.calls[0][1]).toEqual(['org-1', 'caller-1']);
    });

    it('rejects with ForbiddenException when the caller has a role not in the allowed set', async () => {
      mockMetadata(['admin']);
      query.mockResolvedValueOnce({ rows: [{ role: 'developer' }] });
      await expect(guard.canActivate(buildContext({ orgId: 'org-1' }))).rejects.toThrow(ForbiddenException);
    });

    it('rejects with ForbiddenException when the caller has no org_members row at all', async () => {
      mockMetadata(['admin']);
      query.mockResolvedValueOnce({ rows: [] });
      await expect(guard.canActivate(buildContext({ orgId: 'org-1' }))).rejects.toThrow(ForbiddenException);
    });
  });

  describe("source: 'project'", () => {
    it("resolves the org via the project's org_id before checking membership", async () => {
      mockMetadata(['admin', 'lead'], 'project');
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-9' }] }); // projects lookup
      query.mockResolvedValueOnce({ rows: [{ role: 'admin' }] }); // org_members lookup

      await expect(guard.canActivate(buildContext({ projectId: 'proj-1' }))).resolves.toBe(true);
      expect(query.mock.calls[0][0]).toContain('FROM projects');
      expect(query.mock.calls[0][1]).toEqual(['proj-1']);
      expect(query.mock.calls[1][1]).toEqual(['org-9', 'caller-1']);
    });

    it('throws NotFoundException when the project does not exist', async () => {
      mockMetadata(['admin'], 'project');
      query.mockResolvedValueOnce({ rows: [] });
      await expect(guard.canActivate(buildContext({ projectId: 'missing' }))).rejects.toThrow(NotFoundException);
    });
  });

  describe("source: 'team'", () => {
    it("resolves the org via the team's org_id before checking membership", async () => {
      mockMetadata(['admin', 'lead'], 'team');
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-9' }] }); // teams lookup
      query.mockResolvedValueOnce({ rows: [{ role: 'lead' }] }); // org_members lookup

      await expect(guard.canActivate(buildContext({ teamId: 'team-1' }))).resolves.toBe(true);
      expect(query.mock.calls[0][0]).toContain('FROM teams');
    });

    it('throws NotFoundException when the team does not exist', async () => {
      mockMetadata(['admin'], 'team');
      query.mockResolvedValueOnce({ rows: [] });
      await expect(guard.canActivate(buildContext({ teamId: 'missing' }))).rejects.toThrow(NotFoundException);
    });
  });

  describe("source: 'body'", () => {
    it('resolves the org from request.body.orgId (POST /projects, which has no :orgId param)', async () => {
      mockMetadata(['admin', 'lead'], 'body');
      query.mockResolvedValueOnce({ rows: [{ role: 'admin' }] });

      await expect(guard.canActivate(buildContext({}, { orgId: 'org-5', name: 'New Project' }))).resolves.toBe(true);
      expect(query.mock.calls[0][1]).toEqual(['org-5', 'caller-1']);
    });

    it('throws NotFoundException when the body has no orgId', async () => {
      mockMetadata(['admin'], 'body');
      await expect(guard.canActivate(buildContext({}, { name: 'New Project' }))).rejects.toThrow(NotFoundException);
      expect(query).not.toHaveBeenCalled();
    });
  });
});
