import { Pool } from "pg";

/**
 * apps/worker had no Postgres client at all before this — every pipeline
 * class (GraphStore, PostgresIdempotencyStore) was a stub. This pool exists
 * to unblock EmbeddingPipeline only; it is deliberately not wired into the
 * other stubs in this pass. Mirrors apps/api/src/database/pool.ts's shape
 * (one pool per process) rather than inventing a different pattern.
 */
export const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
