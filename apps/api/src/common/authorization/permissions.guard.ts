import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Pool } from 'pg';
import { PG_POOL } from '../../database/database.module';
import { requireUserId, type AuthenticatedRequest } from '../../auth/guards/jwt-auth.guard';
import { RoleService } from '../../role/role.service';
import { REQUIRE_PERMISSION_KEY, REQUIRE_PERMISSION_SOURCE_KEY, type PermissionSource } from './permissions.decorator';

/**
 * Pairs with @RequirePermission(). No-ops (returns true) on routes that
 * don't carry the metadata — same opt-in shape as the OrgRolesGuard this
 * replaces, so it's safe to apply via @UseGuards(JwtAuthGuard,
 * PermissionsGuard) at the controller level and opt individual routes in
 * with the decorator.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly roleService: RoleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.get<string | undefined>(REQUIRE_PERMISSION_KEY, context.getHandler());
    if (!permission) {
      return true;
    }
    const source =
      this.reflector.get<PermissionSource | undefined>(REQUIRE_PERMISSION_SOURCE_KEY, context.getHandler()) ?? 'org';
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = requireUserId(request);
    const { orgId, projectId } = await this.resolveScope(source, request);

    const permissions = await this.roleService.getEffectivePermissions(userId, { orgId, projectId });
    if (!permissions.has(permission)) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }

  private async resolveScope(
    source: PermissionSource,
    request: AuthenticatedRequest,
  ): Promise<{ orgId: string; projectId?: string }> {
    const params = request.params as Record<string, string>;

    if (source === 'org') {
      return { orgId: this.requireParam(params, 'orgId') };
    }

    if (source === 'body') {
      const orgId = (request.body as { orgId?: string } | undefined)?.orgId;
      if (!orgId) {
        throw new NotFoundException('orgId is required');
      }
      return { orgId };
    }

    if (source === 'project') {
      const projectId = this.requireParam(params, 'projectId');
      const result = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
        projectId,
      ]);
      if (result.rows.length === 0) {
        throw new NotFoundException('Project not found');
      }
      return { orgId: result.rows[0].org_id, projectId };
    }

    // team — team-scope permissions (team:manage etc.) resolve purely from
    // the org-role floor today; team_members has no per-member role column
    // to layer a team-specific assignment on top of (see docs/architecture/
    // access-and-inheritance.md's known-gap note), so no projectId-style
    // extra context is needed here beyond the resolved orgId.
    const teamId = this.requireParam(params, 'teamId');
    const result = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM teams WHERE id = $1`, [teamId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Team not found');
    }
    return { orgId: result.rows[0].org_id };
  }

  private requireParam(params: Record<string, string>, key: string): string {
    const value = params[key];
    if (!value) {
      throw new NotFoundException(`${key} is required`);
    }
    return value;
  }
}
