import { Queue } from 'bullmq';
import type { SlackQueryJob } from '@aetherintel/shared';
import { createRedisConnection } from './redis-connection';

// Matches packages/shared/src/queues.ts's QUEUE_NAMES.slackQuery — a literal
// here, not a runtime import, for the same CJS/ESM reason ingestion-queue.ts
// documents (SlackQueryJob above is type-only, safe, elided by TS).
const SLACK_QUERY_QUEUE_NAME = 'slack-query-events';

export function createSlackQueryQueue(): Queue<SlackQueryJob> {
  return new Queue<SlackQueryJob>(SLACK_QUERY_QUEUE_NAME, {
    connection: createRedisConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: 1000,
      removeOnFail: 5000
    }
  });
}
