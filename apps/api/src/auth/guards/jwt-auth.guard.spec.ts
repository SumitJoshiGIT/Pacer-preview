import { ExecutionContext, UnauthorizedException } from '@nestjs/common';

// jose's createRemoteJWKSet fetches a real JWKS over the network the moment
// jwt-auth.guard.ts is imported (module-level side effect — the same class
// of issue as apps/web/lib/auth-client.ts's build-time crash). Mock the
// whole module so import doesn't touch the network, and so jwtVerify's
// result is controlled per test instead of depending on a real key/token.
const jwtVerifyMock = jest.fn<
  Promise<{ payload: Record<string, unknown> }>,
  unknown[]
>();
jest.mock('jose', () => ({
  createRemoteJWKSet: jest.fn(() => ({})),
  jwtVerify: (...args: unknown[]) => jwtVerifyMock(...args),
}));

// jwt-auth.guard.ts only needs jwksUrl (a plain string) from this module,
// but importing the real file pulls in the whole better-auth SDK — an
// ESM-only package (.mjs) that Jest's default CJS transform can't parse at
// all, so the suite fails to even load without this. Not a workaround for
// a bug in this test; this is the real fix for a genuine import-boundary
// problem in the guard itself.
jest.mock('../better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks',
}));

import {
  JwtAuthGuard,
  requireUserId,
  type AuthenticatedRequest,
} from './jwt-auth.guard';

function buildContext(
  headers: Record<string, string | undefined>,
): ExecutionContext {
  const request = {
    headers,
    user: undefined,
  } as unknown as AuthenticatedRequest;
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jwtVerifyMock.mockReset();
    guard = new JwtAuthGuard();
  });

  it('rejects a request with no Authorization header', async () => {
    const context = buildContext({});
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(jwtVerifyMock).not.toHaveBeenCalled();
  });

  it('rejects an Authorization header that is not a Bearer token', async () => {
    const context = buildContext({ authorization: 'Basic dXNlcjpwYXNz' });
    await expect(guard.canActivate(context)).rejects.toThrow(
      'Missing bearer token',
    );
  });

  it('rejects when jose fails to verify the token (invalid/expired/wrong signature)', async () => {
    jwtVerifyMock.mockRejectedValueOnce(
      new Error('signature verification failed'),
    );
    const context = buildContext({ authorization: 'Bearer bad-token' });

    await expect(guard.canActivate(context)).rejects.toThrow(
      'Invalid or expired token',
    );
  });

  it('allows the request through and attaches the verified payload as request.user on success', async () => {
    const payload = { sub: 'user-1', email: 'a@example.com' };
    jwtVerifyMock.mockResolvedValueOnce({ payload });
    const request = {
      headers: { authorization: 'Bearer good-token' },
      user: undefined,
    } as unknown as AuthenticatedRequest;
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual(payload);
    expect(jwtVerifyMock).toHaveBeenCalledWith('good-token', expect.anything());
  });
});

describe('requireUserId', () => {
  it('returns the sub claim when present', () => {
    const req = { user: { sub: 'user-42' } } as unknown as AuthenticatedRequest;
    expect(requireUserId(req)).toBe('user-42');
  });

  it('throws UnauthorizedException when the token has no user (guard never ran / anonymous)', () => {
    const req = { user: undefined } as unknown as AuthenticatedRequest;
    expect(() => requireUserId(req)).toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when the payload has no sub claim', () => {
    const req = {
      user: { email: 'a@example.com' },
    } as unknown as AuthenticatedRequest;
    expect(() => requireUserId(req)).toThrow(
      'Token is missing a subject claim',
    );
  });
});
