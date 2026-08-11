import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from 'pg';

const INITIAL_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

/**
 * Base for services that hold one dedicated LISTEN connection against
 * Postgres — a plain `Client`, deliberately outside `PG_POOL` (LISTEN needs
 * a held session, not a borrowed-and-returned pool connection) — with
 * jittered-backoff reconnect on drop. `NotificationStreamService` and
 * `DomainEventsStreamService` both extend this instead of duplicating the
 * connect/reconnect machinery; a subclass only says which channel to LISTEN
 * on and what to do with each payload.
 */
export abstract class PostgresListener implements OnModuleInit, OnModuleDestroy {
  protected abstract readonly channel: string;
  protected abstract readonly logger: Logger;
  protected abstract onPayload(payload: string): void;

  private client: Client | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private destroyed = false;

  async onModuleInit(): Promise<void> {
    // Fire-and-forget: a slow or failed first connection (e.g. Postgres not
    // reachable yet at boot) must not block Nest's bootstrap or crash the
    // process — real-time push degrades to "nothing happens over this
    // channel," the REST endpoints and reconnect logic pick it up once
    // connectivity returns, so the rest of the app starts regardless.
    void this.connect();
  }

  onModuleDestroy(): void {
    this.destroyed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    void this.client?.end();
  }

  private async connect(): Promise<void> {
    const client = new Client({ connectionString: process.env.POSTGRES_URL });
    client.on('error', (err: Error) => this.handleDisconnect(err));
    client.on('end', () => this.handleDisconnect());
    client.on('notification', (msg) => {
      if (msg.channel === this.channel && msg.payload) this.onPayload(msg.payload);
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${this.channel}`);
    } catch (err) {
      this.logger.warn(`Failed to establish LISTEN connection: ${(err as Error).message}`);
      this.scheduleReconnect();
      return;
    }

    this.client = client;
    this.reconnectAttempt = 0;
    this.logger.log(`Listening on "${this.channel}"`);
  }

  private handleDisconnect(err?: Error): void {
    if (err) this.logger.warn(`LISTEN connection lost: ${err.message}`);
    this.client = null;
    if (!this.destroyed) this.scheduleReconnect();
  }

  // scheduleReconnect can legitimately be called twice for the same drop
  // (pg.Client emits both 'error' and 'end' on a lost connection) — the
  // reconnectTimer guard makes the second call a no-op instead of stacking
  // two reconnect attempts.
  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectTimer) return;
    const delay = Math.min(INITIAL_BACKOFF_MS * 2 ** this.reconnectAttempt, MAX_BACKOFF_MS);
    // Jittered (50%-100% of the backoff), not fixed — spreads out every
    // instance's reconnect attempts instead of them landing in lockstep
    // after a shared outage (e.g. Postgres restart).
    const jitteredDelay = delay * (0.5 + Math.random() * 0.5);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, jitteredDelay);
  }
}
