import { Queue } from 'bullmq';
import type { IngestionJob } from '@aetherintel/shared';
import { createRedisConnection } from './redis-connection';

// Matches packages/shared/src/queues.ts's QUEUE_NAMES.ingestion — not
// imported as a runtime value here because @aetherintel/shared's build
// output is ESM ("export * from './types.js'"), which apps/api's Jest
// setup (CJS transform via ts-jest, no ESM support configured) cannot
// parse when pulled in as a real value import. apps/worker never hits this
// since it runs on native ESM (vitest), not Jest. IngestionJob above is
// safe as a type-only import — TypeScript elides it entirely, so it never
// reaches Jest's module resolution at all.
const INGESTION_QUEUE_NAME = 'ingestion-events';

export function createIngestionQueue(): Queue<IngestionJob> {
  // attempts/backoff matter beyond just "reasonable defaults": apps/worker's
  // `failed` handler only dead-letters once `job.attemptsMade >= job.opts.attempts`,
  // and `job.opts.attempts` comes entirely from what the producer sets here
  // at `.add()` time. Leaving this unset would make every failure
  // dead-letter immediately with zero real retries.
  return new Queue<IngestionJob>(INGESTION_QUEUE_NAME, {
    connection: createRedisConnection(),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 1000,
      removeOnFail: 5000
    }
  });
}
