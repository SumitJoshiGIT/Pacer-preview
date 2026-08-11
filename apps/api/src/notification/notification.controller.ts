import { Controller, Get, MessageEvent, Param, Patch, Req, Sse, UseGuards } from '@nestjs/common';
import { Observable, interval, merge } from 'rxjs';
import { map } from 'rxjs/operators';
import { JwtAuthGuard, requireUserId } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { NotificationService } from './notification.service';
import { NotificationStreamService } from './notification-stream.service';
import { DomainEventsStreamService } from './domain-events-stream.service';
import { SkipTransform } from '../utils/transform.interceptor';

// A dropped connection is silent to the server otherwise (no read error
// until the client actually tries to write) — proxies/load balancers also
// tend to time out a truly idle HTTP connection well before that, so a
// periodic comment-only event keeps this one visibly alive. The client
// ignores 'ping' events; they carry no data of their own.
const HEARTBEAT_MS = 20_000;

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly notificationStreamService: NotificationStreamService,
    private readonly domainEventsStreamService: DomainEventsStreamService,
  ) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.notificationService.findAll(requireUserId(req));
  }

  // The one persistent real-time connection each client holds — despite
  // living under /notifications, it now carries two independent signals,
  // not just this resource's own: 'notification' (a new row in this user's
  // inbox) and 'domain' (an org/project this user might be viewing had its
  // membership/teams/roles/invitations change — see
  // DomainEventsStreamService). Kept as one endpoint rather than two so the
  // client only needs one connection, one auth flow, one reconnect loop.
  //
  // Signal-only either way: an event here means "go refetch", never the
  // data itself — findAll/unreadCount above (and every org/project read
  // endpoint) stay the single source of truth for content, so a payload the
  // client fails to parse or a NOTIFY the server never got still self-heals
  // on the client's next reconnect (it always refetches unconditionally on
  // connect, see use-realtime-sync.ts).
  //
  // @SkipTransform — required, not optional, on an @Sse() route: the global
  // TransformInterceptor wraps every value an Observable emits, and on this
  // route that's every individual SSE message, not just one response. See
  // SkipTransform's doc comment for what that silently broke.
  @SkipTransform()
  @Sse('stream')
  stream(@Req() req: AuthenticatedRequest): Observable<MessageEvent> {
    const userId = requireUserId(req);
    const notifications$ = this.notificationStreamService
      .subscribe(userId)
      .pipe(map((event): MessageEvent => ({ type: 'notification', data: event })));
    const domainEvents$ = this.domainEventsStreamService
      .subscribeAll()
      .pipe(map((event): MessageEvent => ({ type: 'domain', data: event })));
    const heartbeat$ = interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ type: 'ping', data: {} })));
    return merge(notifications$, domainEvents$, heartbeat$);
  }

  @Get('unread-count')
  async unreadCount(@Req() req: AuthenticatedRequest) {
    return { count: await this.notificationService.unreadCount(requireUserId(req)) };
  }

  @Patch(':id/read')
  markRead(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.notificationService.markRead(id, requireUserId(req));
  }
}
