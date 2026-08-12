import { createPrivateKey, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";

interface CachedToken {
  token: string;
  expiresAt: number; // epoch ms
}

// Mirrors apps/api/src/github/github.service.ts's installSessions Map: a
// plain module-level cache with lazy expiry checked on read, no
// setInterval/timer. Installations are bounded by connected orgs, so an
// unbounded prune loop isn't needed the way it is for per-request tokens.
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const tokenCache = new Map<number, CachedToken>();

function getAppId(): string {
  const id = process.env.GITHUB_APP_ID;
  if (!id) {
    throw new Error("GITHUB_APP_ID is not configured");
  }
  return id;
}

/**
 * GITHUB_APP_KEY is stored in .env as just the base64 body, no PEM markers
 * (confirmed by direct testing — neither jose's importPKCS8 nor
 * crypto.createPrivateKey accept it as-is). The key itself is PKCS1
 * ("RSA PRIVATE KEY", GitHub's own default export format), not PKCS8, so
 * jose's importPKCS8 can't be used regardless. Node's crypto.createPrivateKey
 * auto-detects PKCS1 correctly once real PEM markers are present, and its
 * returned KeyObject can be passed straight into jose's SignJWT.sign() —
 * verified end-to-end against the real stored key.
 */
function loadPrivateKey(): KeyObject {
  const raw = process.env.GITHUB_APP_KEY;
  if (!raw) {
    throw new Error("GITHUB_APP_KEY is not configured");
  }
  const body = raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
  const pem = body.includes("BEGIN") ? body : `-----BEGIN RSA PRIVATE KEY-----\n${body}\n-----END RSA PRIVATE KEY-----\n`;
  return createPrivateKey({ key: pem, format: "pem" });
}

async function signAppJwt(): Promise<string> {
  const privateKey = loadPrivateKey();
  const iat = Math.floor(Date.now() / 1000) - 60; // 60s clock-skew buffer
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt(iat)
    .setExpirationTime(iat + 9 * 60) // GitHub caps this at 10 minutes
    .setIssuer(getAppId())
    .sign(privateKey);
}

/**
 * Exchanges the App's JWT for a short-lived installation access token,
 * caching per installationId and refetching once fewer than 5 minutes
 * remain on the current one (GitHub-issued tokens are valid ~1 hour).
 */
export async function getInstallationToken(installationId: number): Promise<string> {
  const cached = tokenCache.get(installationId);
  if (cached && cached.expiresAt - Date.now() > REFRESH_MARGIN_MS) {
    return cached.token;
  }

  const jwt = await signAppJwt();
  const res = await fetch(`https://api.github.com/app/installations/${installationId}/access_tokens`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, Accept: "application/vnd.github+json" }
  });
  if (!res.ok) {
    throw new Error(`GitHub installation token request failed: ${res.status} ${await res.text()}`);
  }
  const body = (await res.json()) as { token: string; expires_at: string };
  const record: CachedToken = { token: body.token, expiresAt: new Date(body.expires_at).getTime() };
  tokenCache.set(installationId, record);
  return record.token;
}
