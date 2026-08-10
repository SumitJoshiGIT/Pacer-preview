import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { buildSetClause } from '../database/build-set-clause';
import { PG_POOL } from '../database/database.module';
import { paginate } from '../database/paginate';
import { throwOnPgWriteError } from '../database/pg-errors';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { CreateProjectDto } from './dto/create-project.dto';
import { FindProjectsQueryDto } from './dto/find-projects-query.dto';
import { GrantProjectTeamDto } from './dto/grant-project-team.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpdateProjectMemberDto } from './dto/update-project-member.dto';
import { UpdateProjectTeamDto } from './dto/update-project-team.dto';
import { Project, ProjectMember, ProjectTeam } from './interfaces/project.interface';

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

interface ProjectTeamRow {
  project_id: string;
  team_id: string;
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

function mapProjectTeamRow(row: ProjectTeamRow): ProjectTeam {
  return {
    projectId: row.project_id,
    teamId: row.team_id,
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

  // No direct addMember here anymore — adding an individual to a project
  // (org member or not; that org-membership precondition this used to
  // enforce is gone, on purpose) is InvitationController's
  // POST /projects/:projectId/invitations now, and only takes effect once
  // accepted. See invitation/invitation.service.ts.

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

  // Team grants (project_teams) are direct/instant, unlike ProjectMember
  // above — the org already controls the team being granted access, so
  // there's no individual to get consent from here.

  async listTeams(projectId: string): Promise<ProjectTeam[]> {
    const result = await this.pool.query<ProjectTeamRow>(
      `SELECT * FROM project_teams WHERE project_id = $1 ORDER BY added_at ASC`,
      [projectId],
    );
    return result.rows.map(mapProjectTeamRow);
  }

  async grantTeam(projectId: string, dto: GrantProjectTeamDto): Promise<ProjectTeam> {
    try {
      const result = await this.pool.query<ProjectTeamRow>(
        `INSERT INTO project_teams (project_id, team_id, role) VALUES ($1, $2, $3) RETURNING *`,
        [projectId, dto.teamId, dto.role],
      );
      return mapProjectTeamRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: 'This team already has access to the project',
        missingRef: 'Project or team not found',
      });
    }
  }

  async updateTeamGrant(projectId: string, teamId: string, dto: UpdateProjectTeamDto): Promise<ProjectTeam> {
    const result = await this.pool.query<ProjectTeamRow>(
      `UPDATE project_teams SET role = $1 WHERE project_id = $2 AND team_id = $3 RETURNING *`,
      [dto.role, projectId, teamId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('This team does not have access to the project');
    }
    return mapProjectTeamRow(result.rows[0]);
  }

  async revokeTeam(projectId: string, teamId: string): Promise<void> {
    const result = await this.pool.query(
      `DELETE FROM project_teams WHERE project_id = $1 AND team_id = $2 RETURNING team_id`,
      [projectId, teamId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException('This team does not have access to the project');
    }
  }
}
