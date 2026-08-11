import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { throwOnPgWriteError } from '../database/pg-errors';
import { sendMail } from '../utils/mailer';
import { NotificationService } from '../notification/notification.service';
import { CreateOrgInvitationDto } from './dto/create-org-invitation.dto';
import { CreateProjectInvitationDto } from './dto/create-project-invitation.dto';
import { Invitation, InvitationScope } from './interfaces/invitation.interface';

interface InvitationRow {
  id: string;
  scope: InvitationScope;
  org_id: string;
  project_id: string | null;
  invited_user_id: string;
  invited_by_user_id: string;
  role: string;
  status: Invitation['status'];
  created_at: string;
  expires_at: string;
  responded_at: string | null;
}

function mapInvitationRow(row: InvitationRow): Invitation {
  return {
    id: row.id,
    scope: row.scope,
    orgId: row.org_id,
    projectId: row.project_id ?? undefined,
    invitedUserId: row.invited_user_id,
    invitedByUserId: row.invited_by_user_id,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    respondedAt: row.responded_at ?? undefined,
  };
}

const WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';

/**
 * One generic invitation flow for both scopes — see infra/postgres/init.sql's
 * invitations table comment for why this isn't two separate systems.
 * Membership itself (org_members/project_members) is written by accept()
 * here for everyone except a resource's own creator: OrgService.create and
 * ProjectService.create each insert exactly one bootstrap row directly, in
 * the same transaction as the org/project itself, since there's no one
 * (and, for an org, no org yet) to send an invitation to. Every other
 * addition — anyone else joining an org or project — goes through accept()
 * below.
 */
@Injectable()
export class InvitationService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly notificationService: NotificationService,
  ) {}

  // Lazily flips any 'pending' row whose expires_at has passed to 'expired'.
  // Called at the top of every method that reads or writes invitations
  // (rather than on a timer/cron, which this project has no infra for) so
  // status is always current by the time anything looks at it — critically
  // including createOrgInvitation/createProjectInvitation's insert, since
  // invitations_unique_pending_org/project only excludes status='pending':
  // without this sweep, a stale-but-still-'pending' row would keep blocking
  // a fresh re-invite to the same person forever.
  private async expireStalePending(): Promise<void> {
    await this.pool.query(
      `UPDATE invitations SET status = 'expired' WHERE status = 'pending' AND expires_at < now()`,
    );
  }

  async createOrgInvitation(orgId: string, dto: CreateOrgInvitationDto, invitedByUserId: string): Promise<Invitation> {
    await this.expireStalePending();
    const org = await this.getOrgOrThrow(orgId);
    const invitee = await this.getUserOrThrow(dto.userId);

    const existing = await this.pool.query(`SELECT 1 FROM org_members WHERE org_id = $1 AND user_id = $2`, [
      orgId,
      dto.userId,
    ]);
    if ((existing.rowCount ?? 0) > 0) {
      throw new ConflictException('User is already a member of this organization');
    }

    let row: InvitationRow;
    try {
      const result = await this.pool.query<InvitationRow>(
        `INSERT INTO invitations (scope, org_id, project_id, invited_user_id, invited_by_user_id, role)
         VALUES ('org', $1, NULL, $2, $3, $4) RETURNING *`,
        [orgId, dto.userId, invitedByUserId, dto.role],
      );
      row = result.rows[0];
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: 'This user already has a pending invitation to this organization',
        missingRef: 'Organization or user not found',
      });
    }

    await this.notifyAndEmail(row, invitee, `join ${org.name}`);
    return mapInvitationRow(row);
  }

  async createProjectInvitation(
    projectId: string,
    dto: CreateProjectInvitationDto,
    invitedByUserId: string,
  ): Promise<Invitation> {
    await this.expireStalePending();
    const project = await this.getProjectOrThrow(projectId);
    const invitee = await this.getUserOrThrow(dto.userId);

    const existing = await this.pool.query(`SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2`, [
      projectId,
      dto.userId,
    ]);
    if ((existing.rowCount ?? 0) > 0) {
      throw new ConflictException('User is already a member of this project');
    }

    let row: InvitationRow;
    try {
      const result = await this.pool.query<InvitationRow>(
        `INSERT INTO invitations (scope, org_id, project_id, invited_user_id, invited_by_user_id, role)
         VALUES ('project', $1, $2, $3, $4, $5) RETURNING *`,
        [project.orgId, projectId, dto.userId, invitedByUserId, dto.role],
      );
      row = result.rows[0];
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: 'This user already has a pending invitation to this project',
        missingRef: 'Project or user not found',
      });
    }

    await this.notifyAndEmail(row, invitee, `join the project "${project.name}"`);
    return mapInvitationRow(row);
  }

  async findMine(userId: string): Promise<Invitation[]> {
    await this.expireStalePending();
    const result = await this.pool.query<InvitationRow>(
      `SELECT * FROM invitations WHERE invited_user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return result.rows.map(mapInvitationRow);
  }

  // Every invitation ever sent for this org (any status), for the org's own
  // Members tab — merged there with org_members so an admin sees accepted /
  // invited / expired as one list of people, not just who's already in.
  // scope='org' only: project invitations are a separate list, see
  // findByProject below.
  async findByOrg(orgId: string): Promise<Invitation[]> {
    await this.expireStalePending();
    const result = await this.pool.query<InvitationRow>(
      `SELECT * FROM invitations WHERE org_id = $1 AND scope = 'org' ORDER BY created_at DESC`,
      [orgId],
    );
    return result.rows.map(mapInvitationRow);
  }

  // Same as findByOrg above, scoped to one project's direct (individual)
  // invitations instead — merged with project_members in the project's own
  // Members panel (ProjectTeamDialog). Team-granted access (project_teams)
  // has no invitation flow of its own, so isn't part of this list.
  async findByProject(projectId: string): Promise<Invitation[]> {
    await this.expireStalePending();
    const result = await this.pool.query<InvitationRow>(
      `SELECT * FROM invitations WHERE project_id = $1 AND scope = 'project' ORDER BY created_at DESC`,
      [projectId],
    );
    return result.rows.map(mapInvitationRow);
  }

  // Real membership only ever gets written here, on acceptance — no
  // org-membership precondition on the project path, deliberately: that's
  // what lets someone outside the org accept a direct project invite.
  async accept(id: string, userId: string): Promise<Invitation> {
    await this.expireStalePending();
    const invitation = await this.getPendingInvitationForUser(id, userId);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      try {
        if (invitation.scope === 'org') {
          await client.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, $3)`, [
            invitation.orgId,
            userId,
            invitation.role,
          ]);
        } else {
          await client.query(`INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, $3)`, [
            invitation.projectId,
            userId,
            invitation.role,
          ]);
        }
      } catch (err) {
        throwOnPgWriteError(err, { conflict: `You're already a member of this ${invitation.scope}` });
      }

      const result = await client.query<InvitationRow>(
        `UPDATE invitations SET status = 'accepted', responded_at = now() WHERE id = $1 RETURNING *`,
        [id],
      );
      await client.query('COMMIT');
      await this.markLinkedNotificationRead(id, userId);
      return mapInvitationRow(result.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async decline(id: string, userId: string): Promise<Invitation> {
    await this.expireStalePending();
    await this.getPendingInvitationForUser(id, userId);
    const result = await this.pool.query<InvitationRow>(
      `UPDATE invitations SET status = 'declined', responded_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    await this.markLinkedNotificationRead(id, userId);
    return mapInvitationRow(result.rows[0]);
  }

  // Inviter-side counterpart to decline() above — same terminal-status
  // transition, but gated by the caller's org/project role (via
  // @RequireOrgRole on the controller), not "is this addressed to me".
  // `scope` narrows to whichever of orgId/projectId the calling controller
  // resolved from the URL, so an org admin can't revoke a different org's
  // invitation by guessing an id. Frees the unique-pending-slot the same
  // way expireStalePending already does — both partial indexes only
  // exclude status='pending'.
  async revoke(id: string, scope: { orgId?: string; projectId?: string }): Promise<Invitation> {
    await this.expireStalePending();
    const result = await this.pool.query<InvitationRow>(`SELECT * FROM invitations WHERE id = $1`, [id]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Invitation not found');
    }
    const invitation = mapInvitationRow(result.rows[0]);
    if (
      (scope.orgId && invitation.orgId !== scope.orgId) ||
      (scope.projectId && invitation.projectId !== scope.projectId)
    ) {
      throw new NotFoundException('Invitation not found');
    }
    if (invitation.status === 'expired') {
      throw new ConflictException('This invitation has already expired');
    }
    if (invitation.status !== 'pending') {
      throw new ConflictException(`This invitation has already been ${invitation.status}`);
    }

    const updated = await this.pool.query<InvitationRow>(
      `UPDATE invitations SET status = 'revoked', responded_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    await this.markLinkedNotificationRead(id, invitation.invitedUserId);
    return mapInvitationRow(updated.rows[0]);
  }

  private async getPendingInvitationForUser(id: string, userId: string): Promise<Invitation> {
    const result = await this.pool.query<InvitationRow>(`SELECT * FROM invitations WHERE id = $1`, [id]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Invitation not found');
    }
    const invitation = mapInvitationRow(result.rows[0]);
    if (invitation.invitedUserId !== userId) {
      throw new ForbiddenException('This invitation is not addressed to you');
    }
    if (invitation.status === 'expired') {
      throw new ConflictException('This invitation has expired');
    }
    if (invitation.status !== 'pending') {
      throw new ConflictException(`This invitation has already been ${invitation.status}`);
    }
    return invitation;
  }

  private async markLinkedNotificationRead(invitationId: string, userId: string): Promise<void> {
    await this.pool.query(`UPDATE notifications SET read = true WHERE invitation_id = $1 AND user_id = $2`, [
      invitationId,
      userId,
    ]);
  }

  private async getOrgOrThrow(orgId: string): Promise<{ id: string; name: string }> {
    const result = await this.pool.query<{ id: string; name: string }>(`SELECT id, name FROM orgs WHERE id = $1`, [
      orgId,
    ]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Organization not found');
    }
    return result.rows[0];
  }

  private async getProjectOrThrow(projectId: string): Promise<{ id: string; orgId: string; name: string }> {
    const result = await this.pool.query<{ id: string; org_id: string; name: string }>(
      `SELECT id, org_id, name FROM projects WHERE id = $1`,
      [projectId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Project not found');
    }
    const row = result.rows[0];
    return { id: row.id, orgId: row.org_id, name: row.name };
  }

  private async getUserOrThrow(userId: string): Promise<{ id: string; email: string; name: string }> {
    const result = await this.pool.query<{ id: string; email: string; name: string }>(
      `SELECT id, email, name FROM users WHERE id = $1`,
      [userId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('User not found');
    }
    return result.rows[0];
  }

  private async notifyAndEmail(
    invitation: InvitationRow,
    invitee: { email: string; name: string },
    targetDescription: string,
  ): Promise<void> {
    const title = `You've been invited to ${targetDescription}`;
    const message = `Role: ${invitation.role}`;

    await this.notificationService.create({
      orgId: invitation.org_id,
      userId: invitation.invited_user_id,
      title,
      message,
      type: 'invitation',
      invitationId: invitation.id,
    });

    const inboxUrl = `${WEB_ORIGIN}/dashboard/inbox`;
    await sendMail({
      to: invitee.email,
      subject: title,
      html: `<p>Hi ${invitee.name || invitee.email},</p><p>${title} (role: ${invitation.role}). Confirm or decline from your inbox.</p><p><a href="${inboxUrl}">${inboxUrl}</a></p>`,
    });
  }
}
