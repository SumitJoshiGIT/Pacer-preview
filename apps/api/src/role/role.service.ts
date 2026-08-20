import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { buildSetClause } from '../database/build-set-clause';
import { throwOnPgWriteError } from '../database/pg-errors';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { PERMISSION_CATALOG, PERMISSION_KEYS, SYSTEM_ROLE_PERMISSIONS, permissionScope } from './permission-catalog';
import type { Permission, Role, RoleScope } from './interfaces/role.interface';

interface RoleRow {
  id: string;
  org_id: string;
  scope: RoleScope;
  name: string;
  description: string | null;
  is_system: boolean;
  system_key: string | null;
  created_at: string;
  updated_at: string;
}

function mapRoleRow(row: RoleRow): Role {
  return {
    id: row.id,
    orgId: row.org_id,
    scope: row.scope,
    name: row.name,
    description: row.description ?? undefined,
    isSystem: row.is_system,
    systemKey: row.system_key ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SYSTEM_ROLE_NAMES: Record<'admin' | 'lead' | 'developer', string> = {
  admin: 'Admin',
  lead: 'Lead',
  developer: 'Developer',
};

/**
 * Custom, org-owned roles layered alongside (not replacing) the existing
 * org_role enum and project_members/project_teams free-text roles — see
 * infra/postgres/init.sql's RBAC comment block. Everything here is lazily
 * self-seeding rather than driven by a migration script: this codebase has
 * no migration framework (see .dev notes from the invite-expiry work), and
 * a script someone has to remember to run is exactly the kind of thing
 * that silently doesn't happen in a new environment. The permission
 * catalog and each org's 3 built-in roles come into existence the first
 * time anything asks for them.
 */
@Injectable()
export class RoleService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async ensurePermissionCatalogSeeded(): Promise<void> {
    const values: unknown[] = [];
    const rows = PERMISSION_CATALOG.map((p, i) => {
      values.push(p.key, p.scope, p.description);
      const base = i * 3;
      return `($${base + 1}, $${base + 2}, $${base + 3})`;
    }).join(', ');
    await this.pool.query(
      `INSERT INTO permissions (key, scope, description) VALUES ${rows} ON CONFLICT (key) DO NOTHING`,
      values,
    );
  }

  /**
   * Covers two cases, not just one: a brand-new org (no system roles yet)
   * AND an org whose system roles were already seeded before
   * permission-catalog.ts grew (e.g. a later org:ai:* addition never
   * reaching an already-seeded admin role — found live while verifying the
   * BYOM feature: an existing org's admin couldn't see the new AI-model
   * settings section despite PERMISSION_CATALOG/SYSTEM_ROLE_PERMISSIONS
   * already listing it for admin). Grants only ever accumulate for system
   * roles (nothing ever revokes one — setRolePermissions rejects is_system
   * roles outright), so "does this role's granted key set contain every
   * key SYSTEM_ROLE_PERMISSIONS currently lists for it" is an exact,
   * cheap-to-check signal for staleness, computed from a single query.
   * This runs on every getEffectivePermissions call (the PermissionsGuard
   * hot path), so the no-op case must stay a single round trip — see the
   * early return below.
   */
  async ensureSystemRolesSeeded(orgId: string): Promise<void> {
    const existing = await this.pool.query<{ id: string; system_key: string; permission_key: string | null }>(
      `SELECT r.id, r.system_key, p.key AS permission_key
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
        WHERE r.org_id = $1 AND r.is_system = true`,
      [orgId],
    );

    const roleInfoByKey = new Map<string, { id: string; grantedKeys: Set<string> }>();
    for (const row of existing.rows) {
      let info = roleInfoByKey.get(row.system_key);
      if (!info) {
        info = { id: row.id, grantedKeys: new Set() };
        roleInfoByKey.set(row.system_key, info);
      }
      if (row.permission_key) info.grantedKeys.add(row.permission_key);
    }

    const systemKeys = ['admin', 'lead', 'developer'] as const;
    const missingRoleKeys = systemKeys.filter((key) => !roleInfoByKey.has(key));
    const staleRoleKeys = systemKeys.filter((key) => {
      const info = roleInfoByKey.get(key);
      return info && SYSTEM_ROLE_PERMISSIONS[key].some((grantKey) => !info.grantedKeys.has(grantKey));
    });

    if (missingRoleKeys.length === 0 && staleRoleKeys.length === 0) return; // fast path — the common case after first seed

    await this.ensurePermissionCatalogSeeded();
    const permissionIds = await this.pool.query<{ id: string; key: string }>(`SELECT id, key FROM permissions`);
    const idByKey = new Map(permissionIds.rows.map((r) => [r.key, r.id]));

    for (const systemKey of missingRoleKeys) {
      const result = await this.pool.query<RoleRow>(
        `INSERT INTO roles (org_id, scope, name, is_system, system_key) VALUES ($1, 'org', $2, true, $3)
         ON CONFLICT (org_id, scope, name) DO NOTHING RETURNING *`,
        [orgId, SYSTEM_ROLE_NAMES[systemKey], systemKey],
      );
      const role = result.rows[0];
      if (role) roleInfoByKey.set(systemKey, { id: role.id, grantedKeys: new Set() });
      // else: lost a race with a concurrent request seeding the same org — no entry, so the grant loop below skips it; the other insert's bindings stand.
    }

    for (const systemKey of [...missingRoleKeys, ...staleRoleKeys]) {
      const info = roleInfoByKey.get(systemKey);
      if (!info) continue;

      const keysToGrant = SYSTEM_ROLE_PERMISSIONS[systemKey].filter((key) => !info.grantedKeys.has(key));
      const bindingValues: unknown[] = [];
      const bindingRows = keysToGrant
        .map((key) => idByKey.get(key))
        .filter((id): id is string => Boolean(id))
        .map((permissionId, i) => {
          bindingValues.push(info.id, permissionId);
          return `($${i * 2 + 1}, $${i * 2 + 2})`;
        })
        .join(', ');
      if (bindingRows) {
        await this.pool.query(
          `INSERT INTO role_permissions (role_id, permission_id) VALUES ${bindingRows} ON CONFLICT DO NOTHING`,
          bindingValues,
        );
      }
    }
  }

  async listPermissions(): Promise<Permission[]> {
    await this.ensurePermissionCatalogSeeded();
    return PERMISSION_CATALOG;
  }

  async findAllForOrg(orgId: string, scope?: RoleScope): Promise<Role[]> {
    await this.ensureSystemRolesSeeded(orgId);
    const values: unknown[] = [orgId];
    let scopeSql = '';
    if (scope) {
      values.push(scope);
      scopeSql = ` AND scope = $${values.length}`;
    }
    const result = await this.pool.query<RoleRow>(
      `SELECT * FROM roles WHERE org_id = $1${scopeSql} ORDER BY is_system DESC, name ASC`,
      values,
    );
    return result.rows.map(mapRoleRow);
  }

  async findOne(roleId: string): Promise<Role> {
    const result = await this.pool.query<RoleRow>(`SELECT * FROM roles WHERE id = $1`, [roleId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Role not found');
    }
    return mapRoleRow(result.rows[0]);
  }

  async create(orgId: string, dto: CreateRoleDto): Promise<Role> {
    await this.ensureSystemRolesSeeded(orgId);
    try {
      const result = await this.pool.query<RoleRow>(
        `INSERT INTO roles (org_id, scope, name, description) VALUES ($1, $2, $3, $4) RETURNING *`,
        [orgId, dto.scope, dto.name, dto.description ?? null],
      );
      return mapRoleRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: `A ${dto.scope} role named "${dto.name}" already exists in this organization`,
        missingRef: 'Organization not found',
      });
    }
  }

  async update(roleId: string, dto: UpdateRoleDto): Promise<Role> {
    const role = await this.findOne(roleId);
    if (role.isSystem) {
      throw new BadRequestException('Built-in roles cannot be renamed or edited');
    }

    const { setSql, values } = buildSetClause({ name: dto.name, description: dto.description });
    if (!setSql) {
      return role;
    }

    let result: { rows: RoleRow[] };
    try {
      result = await this.pool.query<RoleRow>(
        `UPDATE roles SET ${setSql}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`,
        [...values, roleId],
      );
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: dto.name ? `A role named "${dto.name}" already exists in this organization` : undefined,
      });
    }
    return mapRoleRow(result.rows[0]);
  }

  async remove(roleId: string): Promise<void> {
    const role = await this.findOne(roleId);
    if (role.isSystem) {
      throw new BadRequestException('Built-in roles cannot be deleted');
    }

    const inUse = await this.pool.query(
      `SELECT 1 FROM org_members WHERE role_id = $1
       UNION ALL SELECT 1 FROM project_members WHERE role_id = $1
       UNION ALL SELECT 1 FROM project_teams WHERE role_id = $1
       LIMIT 1`,
      [roleId],
    );
    if ((inUse.rowCount ?? 0) > 0) {
      throw new ConflictException('This role is currently assigned to at least one member or team grant');
    }

    await this.pool.query(`DELETE FROM roles WHERE id = $1`, [roleId]);
  }

  async getRolePermissionKeys(roleId: string): Promise<string[]> {
    const result = await this.pool.query<{ key: string }>(
      `SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`,
      [roleId],
    );
    return result.rows.map((r) => r.key);
  }

  async setRolePermissions(roleId: string, permissionKeys: string[]): Promise<string[]> {
    const role = await this.findOne(roleId);
    if (role.isSystem) {
      throw new BadRequestException("Built-in roles' permissions cannot be changed");
    }

    const unknownKey = permissionKeys.find((k) => !PERMISSION_KEYS.has(k));
    if (unknownKey) {
      throw new BadRequestException(`Unknown permission: ${unknownKey}`);
    }
    const mismatched = permissionKeys.find((k) => permissionScope(k) !== role.scope);
    if (mismatched) {
      throw new BadRequestException(`"${mismatched}" is not a ${role.scope}-scope permission`);
    }

    await this.ensurePermissionCatalogSeeded();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);
      if (permissionKeys.length > 0) {
        const idsResult = await client.query<{ id: string; key: string }>(
          `SELECT id, key FROM permissions WHERE key = ANY($1::text[])`,
          [permissionKeys],
        );
        const values: unknown[] = [];
        const rows = idsResult.rows
          .map((r, i) => {
            values.push(roleId, r.id);
            return `($${i * 2 + 1}, $${i * 2 + 2})`;
          })
          .join(', ');
        await client.query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ${rows}`, values);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.getRolePermissionKeys(roleId);
  }

  // The core resolver PermissionsGuard calls. Effective permissions are a
  // UNION across every applicable role a user simultaneously holds for the
  // given scope, never an override — a strict superset of what
  // OrgRolesGuard used to check (org role alone), so migrating a route to
  // @RequirePermission never makes it *more* restrictive than it already
  // was. See docs/architecture/access-and-inheritance.md.
  async getEffectivePermissions(userId: string, ctx: { orgId: string; projectId?: string }): Promise<Set<string>> {
    await this.ensureSystemRolesSeeded(ctx.orgId);
    const permissions = new Set<string>();

    // 1. Org role — the floor for every check, org-scope and project-scope
    // alike (matches OrgRolesGuard's pre-existing behavior, where a
    // project-scoped mutating route was gated purely by org role). The
    // legacy enum role's permissions are ALWAYS included, even when a
    // custom role_id is also assigned — role_id unions on top, it never
    // replaces this floor. This was originally "role_id if set, else the
    // enum role" (an override, not a union) — that let someone assign
    // themselves an empty or under-scoped custom role and silently lock
    // themselves out of everything, including the Roles tab needed to fix
    // it. Every other scope (project direct role, team-granted role, right
    // below) was already additive on top of this same floor; this makes
    // org scope consistent with them instead of a special case.
    const orgMembership = await this.pool.query<{ role: string; role_id: string | null }>(
      `SELECT role, role_id FROM org_members WHERE org_id = $1 AND user_id = $2`,
      [ctx.orgId, userId],
    );
    const membership = orgMembership.rows[0];
    if (membership) {
      const systemRoleId = await this.resolveSystemRoleId(ctx.orgId, membership.role);
      if (systemRoleId) {
        for (const key of await this.getRolePermissionKeys(systemRoleId)) permissions.add(key);
      }
      if (membership.role_id) {
        for (const key of await this.getRolePermissionKeys(membership.role_id)) permissions.add(key);
      }
    }

    if (ctx.projectId) {
      // 2. Direct project membership's assigned custom role, if any — a
      // free-text project_members.role with no role_id contributes nothing
      // beyond the org-role floor above (it never had enforcement meaning).
      const directRole = await this.pool.query<{ role_id: string | null }>(
        `SELECT role_id FROM project_members WHERE project_id = $1 AND user_id = $2`,
        [ctx.projectId, userId],
      );
      const directRoleId = directRole.rows[0]?.role_id;
      if (directRoleId) {
        for (const key of await this.getRolePermissionKeys(directRoleId)) permissions.add(key);
      }

      // 3. Team-granted roles — same project_teams x team_members join as
      // ProjectService.listTeamGrantedMembers (Phase 0a). A person on
      // multiple granted teams gets the union of all of them.
      const teamGrants = await this.pool.query<{ role_id: string | null }>(
        `SELECT pt.role_id FROM project_teams pt
         JOIN team_members tm ON tm.team_id = pt.team_id
         WHERE pt.project_id = $1 AND tm.user_id = $2`,
        [ctx.projectId, userId],
      );
      for (const row of teamGrants.rows) {
        if (row.role_id) {
          for (const key of await this.getRolePermissionKeys(row.role_id)) permissions.add(key);
        }
      }
    }

    return permissions;
  }

  private async resolveSystemRoleId(orgId: string, systemKey: string): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT id FROM roles WHERE org_id = $1 AND system_key = $2`,
      [orgId, systemKey],
    );
    return result.rows[0]?.id ?? null;
  }
}
