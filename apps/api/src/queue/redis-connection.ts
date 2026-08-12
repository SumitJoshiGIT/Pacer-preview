import { Redis } from 'ioredis';

// Producer-side connection for the ingestion-events queue. A factory, not a
// module-level singleton: BullMQ's Queue forces a real connection handshake
// on construction regardless of ioredis's own lazyConnect option, so
// deferring construction until QueueModule's provider is actually resolved
// matters — it means unit tests that substitute INGESTION_QUEUE via
// `useValue` (github.service.spec.ts) never open a real socket at all,
// since Nest's DI container never calls this factory in that case.
export function createRedisConnection(): Redis {
  return new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
}
