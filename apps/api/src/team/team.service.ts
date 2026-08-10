import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { buildSetClause } from '../database/build-set-clause';
import { PG_POOL } from '../database/database.module';
import { throwOnPgWriteError } from '../database/pg-errors';
import { AddTeamMemberDto } from './dto/add-team-member.dto';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { Team, TeamMember } from './interfaces/team.interface';

interface TeamRow {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface TeamMemberRow {
  team_id: string;
  user_id: string;
  added_at: string;
}

function mapTeamRow(row: TeamRow): Team {
  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    description: row.description ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTeamMemberRow(row: TeamMemberRow): TeamMember {
  return {
    teamId: row.team_id,
    userId: row.user_id,
    addedAt: row.added_at,
  };
}

@Injectable()
export class TeamService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async create(orgId: string, dto: CreateTeamDto): Promise<Team> {
    try {
      const result = await this.pool.query<TeamRow>(
        `INSERT INTO teams (org_id, name, description) VALUES ($1, $2, $3) RETURNING *`,
        [orgId, dto.name, dto.description ?? null],
      );
      return mapTeamRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: `A team named "${dto.name}" already exists in this organization`,
        missingRef: 'Organization not found',
      });
    }
  }

  async findAllForOrg(orgId: string): Promise<Team[]> {
    const result = await this.pool.query<TeamRow>(`SELECT * FROM teams WHERE org_id = $1 ORDER BY created_at ASC`, [
      orgId,
    ]);
    return result.rows.map(mapTeamRow);
  }

  async findOne(teamId: string): Promise<Team> {
    const result = await this.pool.query<TeamRow>(`SELECT * FROM teams WHERE id = $1`, [teamId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Team not found');
    }
    return mapTeamRow(result.rows[0]);
  }

  async update(teamId: string, dto: UpdateTeamDto): Promise<Team> {
    const { setSql, values } = buildSetClause({ name: dto.name, description: dto.description });
    if (!setSql) {
      return this.findOne(teamId);
    }

    let result: { rows: TeamRow[] };
    try {
      result = await this.pool.query<TeamRow>(
        `UPDATE teams SET ${setSql}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`,
        [...values, teamId],
      );
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: dto.name ? `A team named "${dto.name}" already exists in this organization` : undefined,
      });
    }

    if (result.rows.length === 0) {
      throw new NotFoundException('Team not found');
    }
    return mapTeamRow(result.rows[0]);
  }

  async remove(teamId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM teams WHERE id = $1 RETURNING id`, [teamId]);
    if (result.rowCount === 0) {
      throw new NotFoundException('Team not found');
    }
  }

  async listMembers(teamId: string): Promise<TeamMember[]> {
    const result = await this.pool.query<TeamMemberRow>(
      `SELECT * FROM team_members WHERE team_id = $1 ORDER BY added_at ASC`,
      [teamId],
    );
    return result.rows.map(mapTeamMemberRow);
  }

  async addMember(teamId: string, dto: AddTeamMemberDto): Promise<TeamMember> {
    const team = await this.findOne(teamId);

    // A team member must already be an org_member of the team's org — same
    // cross-table-check-in-service pattern ProjectService.addMember used to
    // use (before that path moved to invitations); team membership stays a
    // direct/instant action since the org already has authority over its
    // own already-consented members, no invitation needed.
    const membership = await this.pool.query(`SELECT 1 FROM org_members WHERE org_id = $1 AND user_id = $2`, [
      team.orgId,
      dto.userId,
    ]);
    if (membership.rowCount === 0) {
      throw new NotFoundException("User is not a member of this team's organization");
    }

    try {
      const result = await this.pool.query<TeamMemberRow>(
        `INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) RETURNING *`,
        [teamId, dto.userId],
      );
      return mapTeamMemberRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, { conflict: 'User is already a member of this team' });
    }
  }

  async removeMember(teamId: string, userId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM team_members WHERE team_id = $1 AND user_id = $2 RETURNING user_id`, [
      teamId,
      userId,
    ]);
    if (result.rowCount === 0) {
      throw new NotFoundException('Team member not found');
    }
  }
}
