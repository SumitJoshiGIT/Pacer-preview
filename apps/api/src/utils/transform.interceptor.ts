import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { Response } from 'express';
import { map } from 'rxjs/operators';

export const SKIP_TRANSFORM_KEY = 'skipTransform';

/**
 * Opts a route out of the `{statusCode, message, data}` envelope below —
 * for `@Sse()` routes specifically. This global interceptor runs on every
 * value an Observable emits, not just once per request; on an SSE route
 * that means every individual message, and wrapping `{type, data}` into
 * `{statusCode, message, data: {type, data}}` moves `type` out from where
 * NestJS's SseStream looks for it, silently dropping the `event:` line the
 * whole stream depends on (found live: a domain event arrived over the
 * wire as `data: {"type":"domain","data":{...}}` with no `event:` line at
 * all, so the client's `frame.event === "domain"` check never matched).
 */
export const SkipTransform = () => SetMetadata(SKIP_TRANSFORM_KEY, true);

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.reflector.get<boolean>(SKIP_TRANSFORM_KEY, context.getHandler())) {
      return next.handle();
    }
    const response = context.switchToHttp().getResponse<Response>();
    const statusCode = response.statusCode ?? 200;
    return next.handle().pipe(
      map((data: unknown) => ({
        statusCode,
        message: 'success',
        data,
      })),
    );
  }
}
