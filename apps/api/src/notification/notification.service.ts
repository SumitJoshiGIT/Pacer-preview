import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { Notification, NotificationType } from './interfaces/notification.interface';

interface NotificationRow {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
}

// findAll's shape only — the extra columns come from the LEFT JOIN to
// invitations, aliased to avoid colliding with notifications' own org_id.
interface NotificationWithInvitationRow extends NotificationRow {
  invitation_id: string | null;
  invitation_scope: 'org' | 'project' | null;
  invitation_status: 'pending' | 'accepted' | 'declined' | 'revoked' | null;
  invitation_org_id: string | null;
  invitation_project_id: string | null;
  invitation_role: string | null;
}

function mapNotificationRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    read: row.read,
    createdAt: row.created_at,
  };
}

function mapNotificationWithInvitationRow(row: NotificationWithInvitationRow): Notification {
  return {
    ...mapNotificationRow(row),
    invitation:
      row.invitation_id && row.invitation_scope && row.invitation_status && row.invitation_org_id && row.invitation_role
        ? {
            id: row.invitation_id,
            scope: row.invitation_scope,
            status: row.invitation_status,
            orgId: row.invitation_org_id,
            projectId: row.invitation_project_id ?? undefined,
            role: row.invitation_role,
          }
        : undefined,
  };
}

export interface CreateNotificationInput {
  orgId: string;
  userId: string;
  title: string;
  message: string;
  type?: NotificationType;
  invitationId?: string;
}

@Injectable()
export class NotificationService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async findAll(userId: string): Promise<Notification[]> {
    const result = await this.pool.query<NotificationWithInvitationRow>(
      `SELECT
         n.id, n.type, n.title, n.message, n.read, n.created_at,
         i.id AS invitation_id, i.scope AS invitation_scope, i.status AS invitation_status,
         i.org_id AS invitation_org_id, i.project_id AS invitation_project_id, i.role AS invitation_role
       FROM notifications n
       LEFT JOIN invitations i ON i.id = n.invitation_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC`,
      [userId],
    );
    return result.rows.map(mapNotificationWithInvitationRow);
  }

  /** Called by InvitationService (and reusable for any future notification type). */
  async create(input: CreateNotificationInput): Promise<Notification> {
    const result = await this.pool.query<NotificationRow>(
      `INSERT INTO notifications (org_id, user_id, type, invitation_id, title, message)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, type, title, message, read, created_at`,
      [input.orgId, input.userId, input.type ?? 'info', input.invitationId ?? null, input.title, input.message],
    );
    return mapNotificationRow(result.rows[0]);
  }

  async markRead(id: string, userId: string): Promise<Notification> {
    const result = await this.pool.query<NotificationRow>(
      `UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2
       RETURNING id, type, title, message, read, created_at`,
      [id, userId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Notification not found');
    }
    return mapNotificationRow(result.rows[0]);
  }

  async unreadCount(userId: string): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read = false`,
      [userId],
    );
    return Number(result.rows[0].count);
  }
}
