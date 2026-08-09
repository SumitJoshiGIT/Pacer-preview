import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import type { Request } from 'express';
import { jwksUrl } from '../better-auth.instance';

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
}

/** Better Auth's jwt() plugin sets the JWT `sub` claim to the user's id. */
export function requireUserId(req: AuthenticatedRequest): string {
  const userId = req.user?.sub;
  if (!userId) {
    throw new UnauthorizedException('Token is missing a subject claim');
  }
  return userId;
}

// Module-level singleton: createRemoteJWKSet caches the fetched key set and
// handles rotation internally, so it must not be re-created per request.
const jwks = createRemoteJWKSet(new URL(jwksUrl));

@Injectable()
export class JwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const token = authHeader.slice('Bearer '.length);

    try {
      const { payload } = await jwtVerify(token, jwks);
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
