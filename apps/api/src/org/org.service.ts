import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { buildSetClause } from '../database/build-set-clause';
import { PG_POOL } from '../database/database.module';
import { paginate } from '../database/paginate';
import { throwOnPgWriteError } from '../database/pg-errors';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdateOrgDto } from './dto/update-org.dto';
import { UpdateOrgMemberDto } from './dto/update-org-member.dto';
import { Org, OrgMember } from './interfaces/org.interface';

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  updated_at: string;
}

interface OrgMemberRow {
  org_id: string;
  user_id: string;
  role: OrgMember['role'];
  joined_at: string;
}

function mapOrgRow(row: OrgRow): Org {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrgMemberRow(row: OrgMemberRow): OrgMember {
  return {
    orgId: row.org_id,
    userId: row.user_id,
    role: row.role,
    joinedAt: row.joined_at,
  };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Injectable()
export class OrgService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Transactional: an org whose creator wasn't inserted as its first admin
  // member would be immediately unmanageable by them once OrgRolesGuard is
  // in place (they'd have no org_members row to authorize against), so
  // these two inserts must succeed or fail together.
  async create(dto: CreateOrgDto, creatorId: string): Promise<Org> {
    const slug = dto.slug ?? slugify(dto.name);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<OrgRow>(`INSERT INTO orgs (name, slug) VALUES ($1, $2) RETURNING *`, [
        dto.name,
        slug,
      ]);
      const org = result.rows[0];
      await client.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'admin')`, [
        org.id,
        creatorId,
      ]);
      await client.query('COMMIT');
      return mapOrgRow(org);
    } catch (err) {
      await client.query('ROLLBACK');
      throwOnPgWriteError(err, { conflict: `An organization with slug "${slug}" already exists` });
    } finally {
      client.release();
    }
  }

  findAll(query: PaginationQueryDto): Promise<PaginatedResult<Org>> {
    return paginate<OrgRow, Org>(this.pool, {
      selectSql: `SELECT * FROM orgs`,
      countSql: `SELECT COUNT(*) FROM orgs`,
      values: [],
      page: query.page,
      limit: query.limit,
      mapRow: mapOrgRow,
    });
  }

  async findOne(orgId: string): Promise<Org> {
    const result = await this.pool.query<OrgRow>(`SELECT * FROM orgs WHERE id = $1`, [orgId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Organization not found');
    }
    return mapOrgRow(result.rows[0]);
  }

  async update(orgId: string, dto: UpdateOrgDto): Promise<Org> {
    const { setSql, values } = buildSetClause({ name: dto.name, slug: dto.slug });
    if (!setSql) {
      return this.findOne(orgId);
    }

    let result: { rows: OrgRow[] };
    try {
      result = await this.pool.query<OrgRow>(
        `UPDATE orgs SET ${setSql}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`,
        [...values, orgId],
      );
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: dto.slug ? `An organization with slug "${dto.slug}" already exists` : undefined,
      });
    }

    if (result.rows.length === 0) {
      throw new NotFoundException('Organization not found');
    }
    return mapOrgRow(result.rows[0]);
  }

  async remove(orgId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM orgs WHERE id = $1 RETURNING id`, [orgId]);
    if (result.rowCount === 0) {
      throw new NotFoundException('Organization not found');
    }
  }

  async listMembers(orgId: string): Promise<OrgMember[]> {
    const result = await this.pool.query<OrgMemberRow>(
      `SELECT * FROM org_members WHERE org_id = $1 ORDER BY joined_at ASC`,
      [orgId],
    );
    return result.rows.map(mapOrgMemberRow);
  }

  // No direct addMember here anymore — org membership is only granted by
  // InvitationService.accept() once the invited user confirms, per this
  // feature's whole point (see invitation/invitation.service.ts).

  async updateMember(orgId: string, userId: string, dto: UpdateOrgMemberDto): Promise<OrgMember> {
    const result = await this.pool.query<OrgMemberRow>(
      `UPDATE org_members SET role = $1 WHERE org_id = $2 AND user_id = $3 RETURNING *`,
      [dto.role, orgId, userId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Organization member not found');
    }
    return mapOrgMemberRow(result.rows[0]);
  }

  async removeMember(orgId: string, userId: string): Promise<void> {
    const result = await this.pool.query(
      `DELETE FROM org_members WHERE org_id = $1 AND user_id = $2 RETURNING user_id`,
      [orgId, userId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException('Organization member not found');
    }
  }
}
