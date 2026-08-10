import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Pool } from 'pg';
import { PG_POOL } from '../../database/database.module';
import { requireUserId, type AuthenticatedRequest } from '../../auth/guards/jwt-auth.guard';
import type { UserRole } from '../../user/interfaces/user.interface';
import { ORG_ROLES_KEY, ORG_ROLE_SOURCE_KEY, type OrgRoleSource } from './org-roles.decorator';

/**
 * Pairs with @RequireOrgRole(). No-ops (returns true) on routes that don't
 * carry the metadata, so it's safe to apply globally-ish via
 * @UseGuards(JwtAuthGuard, OrgRolesGuard) on a controller and opt individual
 * mutating routes in with the decorator, rather than repeating both guards
 * on every single route.
 */
@Injectable()
export class OrgRolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(PG_POOL) private readonly pool: Pool,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.get<UserRole[] | undefined>(ORG_ROLES_KEY, context.getHandler());
    if (!roles) {
      return true;
    }
    const source = this.reflector.get<OrgRoleSource | undefined>(ORG_ROLE_SOURCE_KEY, context.getHandler()) ?? 'org';
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = requireUserId(request);
    const orgId = await this.resolveOrgId(source, request);

    const result = await this.pool.query<{ role: UserRole }>(
      `SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2`,
      [orgId, userId],
    );
    const membership = result.rows[0];
    if (!membership || !roles.includes(membership.role)) {
      throw new ForbiddenException('You do not have permission to perform this action for this organization');
    }
    return true;
  }

  private async resolveOrgId(source: OrgRoleSource, request: AuthenticatedRequest): Promise<string> {
    const params = request.params as Record<string, string>;

    if (source === 'org') {
      return this.requireParam(params, 'orgId');
    }

    if (source === 'body') {
      const orgId = (request.body as { orgId?: string } | undefined)?.orgId;
      if (!orgId) {
        throw new NotFoundException('orgId is required');
      }
      return orgId;
    }

    if (source === 'project') {
      const projectId = this.requireParam(params, 'projectId');
      const result = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
        projectId,
      ]);
      if (result.rows.length === 0) {
        throw new NotFoundException('Project not found');
      }
      return result.rows[0].org_id;
    }

    const teamId = this.requireParam(params, 'teamId');
    const result = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM teams WHERE id = $1`, [teamId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Team not found');
    }
    return result.rows[0].org_id;
  }

  private requireParam(params: Record<string, string>, key: string): string {
    const value = params[key];
    if (!value) {
      throw new NotFoundException(`${key} is required`);
    }
    return value;
  }
}
