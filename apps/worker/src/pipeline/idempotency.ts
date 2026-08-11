import type { Pool } from "pg";

export interface IdempotencyStore {
  hasProcessed(deliveryId: string): Promise<boolean>;
  markProcessed(deliveryId: string): Promise<void>;
}

/**
 * Reads/updates rows in `ingestion_idempotency` — never inserts. Rows are
 * created by apps/api's webhook claim step (GithubService, apps/api/src/
 * github/github.service.ts) before a job is ever enqueued; the worker only
 * ever transitions an already-claimed row to 'done'.
 */
export class PostgresIdempotencyStore implements IdempotencyStore {
  constructor(private readonly pool: Pool) {}

  /**
   * True only once markProcessed() has run for this delivery. A missing row
   * (e.g. a job enqueued directly in a test/manual run, bypassing apps/api's
   * claim step) is treated as "not yet processed", not an error — its
   * absence just means no claim was ever recorded, not that the work is done.
   */
  async hasProcessed(deliveryId: string): Promise<boolean> {
    const result = await this.pool.query<{ status: string }>(
      `SELECT status FROM ingestion_idempotency WHERE delivery_id = $1`,
      [deliveryId]
    );
    return result.rows[0]?.status === "done";
  }

  async markProcessed(deliveryId: string): Promise<void> {
    await this.pool.query(
      `UPDATE ingestion_idempotency SET status = 'done', completed_at = now() WHERE delivery_id = $1`,
      [deliveryId]
    );
  }
}
