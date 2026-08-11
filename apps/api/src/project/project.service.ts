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
import { Project, ProjectMember, ProjectTeam, ProjectTeamMember } from './interfaces/project.interface';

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
  role_id: string | null;
  added_at: string;
}

interface ProjectTeamRow {
  project_id: string;
  team_id: string;
  role: string;
  role_id: string | null;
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
    roleId: row.role_id ?? undefined,
    addedAt: row.added_at,
  };
}

function mapProjectTeamRow(row: ProjectTeamRow): ProjectTeam {
  return {
    projectId: row.project_id,
    teamId: row.team_id,
    role: row.role,
    roleId: row.role_id ?? undefined,
    addedAt: row.added_at,
  };
}

@Injectable()
export class ProjectService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Transactional, like OrgService.create: the creator becomes a real
  // project_members row (role 'Owner') in the same transaction as the
  // insert, not a follow-up step — otherwise they'd need project:read on a
  // project they hold no membership in at all to even see it, and
  // wouldn't appear in their own Members panel. This is the one place
  // project_members is written outside of InvitationService.accept() (see
  // its class doc comment) — the same bootstrap exception OrgService.create
  // already carves out for org_members, for the same reason: there's no
  // one to send an invitation to yet.
  async create(dto: CreateProjectDto, creatorId: string): Promise<Project> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<ProjectRow>(
        `INSERT INTO projects (org_id, name, description, status, owner_id)
         VALUES ($1, $2, $3, COALESCE($4, 'draft'), $5) RETURNING *`,
        [dto.orgId, dto.name, dto.description ?? null, dto.status ?? null, creatorId],
      );
      const project = result.rows[0];
      await client.query(`INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'Owner')`, [
        project.id,
        creatorId,
      ]);
      await client.query('COMMIT');
      return mapProjectRow(project);
    } catch (err) {
      await client.query('ROLLBACK');
      throwOnPgWriteError(err, { missingRef: 'Organization not found' });
    } finally {
      client.release();
    }
  }

  findAll(query: FindProjectsQueryDto): Promise<PaginatedResult<Project>> {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (query.orgId) {
      values.push(query.orgId);
      conditions.push(`org_id = $${values.length}`);
    }
    if (query.search) {
      values.push(`%${query.search}%`);
      conditions.push(`name ILIKE $${values.length}`);
    }
    const whereSql = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';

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
    if (dto.roleId) {
      await this.assertProjectScopeRole(projectId, dto.roleId);
    }

    const { setSql, values } = buildSetClause({ role: dto.role, role_id: dto.roleId });
    const result = await this.pool.query<ProjectMemberRow>(
      `UPDATE project_members SET ${setSql} WHERE project_id = $${values.length + 1} AND user_id = $${values.length + 2} RETURNING *`,
      [...values, projectId, userId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Project member not found');
    }
    return mapProjectMemberRow(result.rows[0]);
  }

  // Guards against assigning a role that doesn't exist, belongs to a
  // different org than this project's, or isn't project-scope — mirrors
  // OrgService.assertOrgScopeRole. See RoleService.getEffectivePermissions.
  private async assertProjectScopeRole(projectId: string, roleId: string): Promise<void> {
    const result = await this.pool.query<{ scope: string }>(
      `SELECT r.scope FROM roles r JOIN projects p ON p.org_id = r.org_id WHERE r.id = $1 AND p.id = $2`,
      [roleId, projectId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException("Role not found in this project's organization");
    }
    if (result.rows[0].scope !== 'project') {
      throw new NotFoundException('This role is not a project-scope role');
    }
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

  // Self-service — a member removing themselves, not an admin removing
  // someone else, so it's deliberately not gated by project:members:manage
  // (see ProjectController.leave). Doesn't touch a stale owner_id if the
  // creator leaves their own project: nothing in this codebase reads
  // owner_id to gate access (permissions come from org role + role_id, see
  // RoleService.getEffectivePermissions), it's informational provenance
  // only, same tolerance for a dangling reference as invitedByUserId
  // elsewhere in this schema.
  async leave(projectId: string, userId: string): Promise<void> {
    const result = await this.pool.query(
      `DELETE FROM project_members WHERE project_id = $1 AND user_id = $2 RETURNING user_id`,
      [projectId, userId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException('You are not a member of this project');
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
    if (dto.roleId) {
      await this.assertProjectScopeRole(projectId, dto.roleId);
    }

    const { setSql, values } = buildSetClause({ role: dto.role, role_id: dto.roleId });
    const result = await this.pool.query<ProjectTeamRow>(
      `UPDATE project_teams SET ${setSql} WHERE project_id = $${values.length + 1} AND team_id = $${values.length + 2} RETURNING *`,
      [...values, projectId, teamId],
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

  // The join listTeams above deliberately doesn't do — resolves each
  // project_teams grant down to the individual people who inherit it via
  // team_members, so the Members panel can show a person's real effective
  // access instead of only their direct project_members/invitation status.
  // See docs/architecture/access-and-inheritance.md.
  async listTeamGrantedMembers(projectId: string): Promise<ProjectTeamMember[]> {
    const result = await this.pool.query<{ user_id: string; team_id: string; team_name: string; role: string }>(
      `SELECT tm.user_id, pt.team_id, t.name AS team_name, pt.role
       FROM project_teams pt
       JOIN team_members tm ON tm.team_id = pt.team_id
       JOIN teams t ON t.id = pt.team_id
       WHERE pt.project_id = $1
       ORDER BY tm.added_at ASC`,
      [projectId],
    );
    return result.rows.map((r) => ({ userId: r.user_id, teamId: r.team_id, teamName: r.team_name, role: r.role }));
  }
}
