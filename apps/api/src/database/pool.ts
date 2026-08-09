import { Pool } from 'pg';

/**
 * Single connection pool shared by Better Auth (auth/better-auth.instance.ts)
 * and every feature module's DB queries — one pool per process, not one per
 * consumer, so we don't open two independent connection pools against the
 * same Postgres instance.
 */
export const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
