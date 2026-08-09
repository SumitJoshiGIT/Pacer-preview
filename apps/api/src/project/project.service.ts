import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { buildSetClause } from '../database/build-set-clause';
import { PG_POOL } from '../database/database.module';
import { paginate } from '../database/paginate';
import { throwOnPgWriteError } from '../database/pg-errors';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { AddProjectMemberDto } from './dto/add-project-member.dto';
import { CreateProjectDto } from './dto/create-project.dto';
import { FindProjectsQueryDto } from './dto/find-projects-query.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpdateProjectMemberDto } from './dto/update-project-member.dto';
import { Project, ProjectMember } from './interfaces/project.interface';

interface ProjectRow {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  status: Project['status'];
  owner_id: string | null;
  created_at: string;
  updated_at: string;
}

interface ProjectMemberRow {
  project_id: string;
  user_id: string;
  role: string;
  added_at: string;
}

function mapProjectRow(row: ProjectRow): Project {
  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    description: row.description ?? undefined,
    status: row.status,
    ownerId: row.owner_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProjectMemberRow(row: ProjectMemberRow): ProjectMember {
  return {
    projectId: row.project_id,
    userId: row.user_id,
    role: row.role,
    addedAt: row.added_at,
  };
}

@Injectable()
export class ProjectService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async create(dto: CreateProjectDto): Promise<Project> {
    try {
      const result = await this.pool.query<ProjectRow>(
        `INSERT INTO projects (org_id, name, description, status)
         VALUES ($1, $2, $3, COALESCE($4, 'draft')) RETURNING *`,
        [dto.orgId, dto.name, dto.description ?? null, dto.status ?? null],
      );
      return mapProjectRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, { missingRef: 'Organization not found' });
    }
  }

  findAll(query: FindProjectsQueryDto): Promise<PaginatedResult<Project>> {
    const values: unknown[] = [];
    let whereSql = '';
    if (query.orgId) {
      values.push(query.orgId);
      whereSql = ` WHERE org_id = $${values.length}`;
    }

    return paginate<ProjectRow, Project>(this.pool, {
      selectSql: `SELECT * FROM projects${whereSql}`,
      countSql: `SELECT COUNT(*) FROM projects${whereSql}`,
      values,
      page: query.page,
      limit: query.limit,
      mapRow: mapProjectRow,
    });
  }

  async findOne(projectId: string): Promise<Project> {
    const result = await this.pool.query<ProjectRow>(`SELECT * FROM projects WHERE id = $1`, [projectId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Project not found');
    }
    return mapProjectRow(result.rows[0]);
  }

  async update(projectId: string, dto: UpdateProjectDto): Promise<Project> {
    const { setSql, values } = buildSetClause({
      name: dto.name,
      description: dto.description,
      status: dto.status,
    });
    if (!setSql) {
      return this.findOne(projectId);
    }

    const result = await this.pool.query<ProjectRow>(
      `UPDATE projects SET ${setSql}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`,
      [...values, projectId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Project not found');
    }
    return mapProjectRow(result.rows[0]);
  }

  async remove(projectId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM projects WHERE id = $1 RETURNING id`, [projectId]);
    if (result.rowCount === 0) {
      throw new NotFoundException('Project not found');
    }
  }

  async listMembers(projectId: string): Promise<ProjectMember[]> {
    const result = await this.pool.query<ProjectMemberRow>(
      `SELECT * FROM project_members WHERE project_id = $1 ORDER BY added_at ASC`,
      [projectId],
    );
    return result.rows.map(mapProjectMemberRow);
  }

  async addMember(projectId: string, dto: AddProjectMemberDto): Promise<ProjectMember> {
    const project = await this.findOne(projectId);

    // A project member must already be a member of the project's org — this
    // cross-table check can't be expressed as a DB constraint, so it's
    // enforced here before the insert.
    const membership = await this.pool.query(`SELECT 1 FROM org_members WHERE org_id = $1 AND user_id = $2`, [
      project.orgId,
      dto.userId,
    ]);
    if (membership.rowCount === 0) {
      throw new NotFoundException("User is not a member of this project's organization");
    }

    try {
      const result = await this.pool.query<ProjectMemberRow>(
        `INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, $3) RETURNING *`,
        [projectId, dto.userId, dto.role],
      );
      return mapProjectMemberRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, { conflict: 'User is already a member of this project' });
    }
  }

  async updateMember(projectId: string, userId: string, dto: UpdateProjectMemberDto): Promise<ProjectMember> {
    const result = await this.pool.query<ProjectMemberRow>(
      `UPDATE project_members SET role = $1 WHERE project_id = $2 AND user_id = $3 RETURNING *`,
      [dto.role, projectId, userId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Project member not found');
    }
    return mapProjectMemberRow(result.rows[0]);
  }

  async removeMember(projectId: string, userId: string): Promise<void> {
    const result = await this.pool.query(
      `DELETE FROM project_members WHERE project_id = $1 AND user_id = $2 RETURNING user_id`,
      [projectId, userId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException('Project member not found');
    }
  }
}
