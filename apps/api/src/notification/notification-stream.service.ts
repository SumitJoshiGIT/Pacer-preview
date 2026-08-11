import { Injectable, Logger } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { PostgresListener } from './postgres-listener';

interface NotificationStreamEvent {
  userId: string;
  id: string;
}

const CHANNEL = 'notifications_channel';

/**
 * The `notifications_notify_insert` trigger (infra/postgres/init.sql)
 * publishes `{ userId, id }` on this channel for every notification row
 * inserted, regardless of which API instance — or code path — did the
 * inserting. See PostgresListener for the connection/reconnect machinery
 * this extends.
 *
 * Fan-out to individual browser tabs is a single shared RxJS Subject, not a
 * Map<userId, ...> registry: every payload is broadcast to every subscriber
 * and each SSE connection (NotificationController.stream) filters to its
 * own userId. RxJS already handles the multi-subscriber bookkeeping a
 * manual registry would otherwise need.
 */
@Injectable()
export class NotificationStreamService extends PostgresListener {
  protected readonly channel = CHANNEL;
  protected readonly logger = new Logger(NotificationStreamService.name);
  private readonly events = new Subject<NotificationStreamEvent>();

  /** Every event for `userId`, filtered from the single shared stream. */
  subscribe(userId: string): Observable<{ id: string }> {
    return this.events.pipe(
      filter((event) => event.userId === userId),
      map((event) => ({ id: event.id })),
    );
  }

  protected onPayload(payload: string): void {
    try {
      this.events.next(JSON.parse(payload) as NotificationStreamEvent);
    } catch {
      this.logger.warn(`Malformed NOTIFY payload on "${CHANNEL}": ${payload}`);
    }
  }
}
