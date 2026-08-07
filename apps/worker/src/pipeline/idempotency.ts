import { NotImplementedError } from "../lib/errors.js";

export interface IdempotencyStore {
  hasProcessed(deliveryId: string): Promise<boolean>;
  markProcessed(deliveryId: string): Promise<void>;
}

/**
 * Backed by a unique index on `delivery_id` (see `ingestion_events` in
 * infra/postgres/init.sql and the reliability table in the GitHub Integration doc).
 */
export class PostgresIdempotencyStore implements IdempotencyStore {
  async hasProcessed(_deliveryId: string): Promise<boolean> {
    throw new NotImplementedError("PostgresIdempotencyStore.hasProcessed");
  }

  async markProcessed(_deliveryId: string): Promise<void> {
    throw new NotImplementedError("PostgresIdempotencyStore.markProcessed");
  }
}
