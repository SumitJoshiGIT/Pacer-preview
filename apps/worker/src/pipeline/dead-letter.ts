import { Queue } from "bullmq";
import type { Redis } from "ioredis";
import { QUEUE_NAMES } from "@aetherintel/shared";

export interface DeadLetterEntry {
  job: unknown;
  reason: string;
  failedAt: string;
}

/** Sink for jobs that exhausted retries — System Design §8, GitHub Integration §Reliability. */
export class DeadLetterQueue {
  private readonly queue: Queue<DeadLetterEntry>;

  constructor(connection: Redis) {
    this.queue = new Queue<DeadLetterEntry>(QUEUE_NAMES.ingestionDlq, { connection });
  }

  async push(job: unknown, error: unknown): Promise<void> {
    await this.queue.add("dead-letter", {
      job,
      reason: error instanceof Error ? error.message : String(error),
      failedAt: new Date().toISOString()
    });
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
