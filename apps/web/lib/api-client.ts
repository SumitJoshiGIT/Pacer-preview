const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

// Business routes (openapi.yaml's bearerAuth) need a JWT, not the Better
// Auth session cookie directly — GET /api/v1/auth/token exchanges the
// cookie-authenticated session for one (see Flow 3 in
// apps/docs/.../architecture/authentication.md). Cached in memory only
// (not localStorage): the JWT is short-lived and cheap to refetch, and
// keeping it out of any persistent client storage avoids handing an XSS bug
// a long-lived credential to steal.
let cachedToken: string | null = null;

async function fetchToken(): Promise<string> {
  // Relative, not `${API_BASE}/...`: this call carries the session cookie,
  // so it goes through next.config.ts's rewrite instead of apps/api
  // directly — same reasoning as auth-client.ts's baseURL. Every other
  // fetch in this file uses API_BASE unchanged, since Bearer JWTs aren't
  // cookie-based and have no need for the proxy.
  const res = await fetch(`/api/v1/auth/token`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("Not authenticated");
  }
  const { token } = (await res.json()) as { token: string };
  cachedToken = token;
  return token;
}

/** Fetch wrapper for authenticated business routes (/api/v1/projects, /orgs, ...). */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = cachedToken ?? (await fetchToken());

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });

  if (res.status !== 401) {
    return res;
  }

  // Cached token expired or was revoked — refetch once and retry.
  cachedToken = null;
  const freshToken = await fetchToken();
  return fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${freshToken}` },
  });
}

export function clearCachedToken(): void {
  cachedToken = null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ErrorBody {
  message?: string | string[];
}

/** Throws ApiError for non-ok responses, parsing Nest's default error shape ({message, statusCode}). */
export async function throwIfNotOk(res: Response): Promise<void> {
  if (res.ok) {
    return;
  }
  const body = (await res.json().catch(() => null)) as ErrorBody | null;
  const message = Array.isArray(body?.message)
    ? body.message.join(", ")
    : (body?.message ?? res.statusText);
  throw new ApiError(message, res.status);
}
