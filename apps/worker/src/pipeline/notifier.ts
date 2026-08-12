import type { Pool } from "pg";

export interface IngestionNotificationIntent {
  repositoryId: string;
  title: string;
  message: string;
}

interface Recipient {
  orgId: string;
  userId: string;
}

/**
 * Fans an ingestion-complete notification out to every member of the org
 * that owns the repository — one INSERT per recipient. Each insert fires
 * infra/postgres/init.sql's notify_new_notification trigger, which
 * apps/api's NotificationStreamService is already LISTENing for on
 * notifications_channel, so delivery over the existing
 * GET /notifications/stream SSE endpoint needs zero apps/api changes.
 */
export async function notifyIngestionComplete(pool: Pool, intent: IngestionNotificationIntent): Promise<void> {
  const recipients = await pool.query<Recipient>(
    `SELECT p.org_id AS "orgId", om.user_id AS "userId"
       FROM repositories r
       JOIN projects p ON p.id = r.project_id
       JOIN org_members om ON om.org_id = p.org_id
      WHERE r.id = $1`,
    [intent.repositoryId]
  );

  await Promise.all(
    recipients.rows.map((recipient) =>
      pool.query(
        `INSERT INTO notifications (org_id, user_id, type, title, message)
         VALUES ($1, $2, 'info', $3, $4)`,
        [recipient.orgId, recipient.userId, intent.title, intent.message]
      )
    )
  );
}
