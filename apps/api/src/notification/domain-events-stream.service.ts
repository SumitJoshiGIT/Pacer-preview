import { Injectable, Logger } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import { PostgresListener } from './postgres-listener';

export interface DomainEvent {
  table: string;
  op: 'INSERT' | 'UPDATE' | 'DELETE';
  orgId: string | null;
  projectId?: string | null;
}

const CHANNEL = 'domain_events_channel';

/**
 * The `notify_org_scoped_change` / `notify_invitation_change` /
 * `notify_project_scoped_change` triggers (infra/postgres/init.sql)
 * publish a tiny `{ table, op, orgId, projectId? }` payload on this channel
 * for every write to org_members, project_members, project_teams, teams,
 * roles, or invitations — the same collaborative-viewing surface
 * permission-catalog.ts already scopes RBAC to.
 *
 * Unlike NotificationStreamService (per-user, filtered server-side),
 * this broadcasts to every connected client: the payload carries no member
 * names/emails/roles, only opaque ids, so the tradeoff is a client learning
 * "org X changed" for an org it isn't in, never any actual content — see
 * the init.sql comment above these triggers for the full reasoning. Each
 * client decides for itself whether an event is relevant by checking
 * whether it has that org/project's data mounted (use-realtime-sync.ts).
 */
@Injectable()
export class DomainEventsStreamService extends PostgresListener {
  protected readonly channel = CHANNEL;
  protected readonly logger = new Logger(DomainEventsStreamService.name);
  private readonly events = new Subject<DomainEvent>();

  subscribeAll(): Observable<DomainEvent> {
    return this.events.asObservable();
  }

  protected onPayload(payload: string): void {
    try {
      this.events.next(JSON.parse(payload) as DomainEvent);
    } catch {
      this.logger.warn(`Malformed NOTIFY payload on "${CHANNEL}": ${payload}`);
    }
  }
}
