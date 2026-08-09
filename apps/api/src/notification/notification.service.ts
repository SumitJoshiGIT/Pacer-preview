import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { Notification } from './interfaces/notification.interface';

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
}

function mapNotificationRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    read: row.read,
    createdAt: row.created_at,
  };
}

@Injectable()
export class NotificationService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async findAll(userId: string): Promise<Notification[]> {
    const result = await this.pool.query<NotificationRow>(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return result.rows.map(mapNotificationRow);
  }
}
