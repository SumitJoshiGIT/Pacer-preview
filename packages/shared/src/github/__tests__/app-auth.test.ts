import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { decodeJwt } from "jose";

let pemBody: string;

beforeAll(() => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs1", format: "pem" }
  });
  // Strip the PEM markers to mimic exactly how GITHUB_APP_KEY is actually
  // stored in .env — just the base64 body, no BEGIN/END lines.
  pemBody = privateKey
    .replace("-----BEGIN RSA PRIVATE KEY-----\n", "")
    .replace("\n-----END RSA PRIVATE KEY-----\n", "");
});

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.stubEnv("GITHUB_APP_ID", "4541146");
  vi.stubEnv("GITHUB_APP_KEY", pemBody);
});

describe("getInstallationToken", () => {
  it("signs a JWT with the correct issuer/expiry and fetches a fresh token on first call", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: "installation-token-1", expires_at: new Date(Date.now() + 3600_000).toISOString() })
    });
    vi.stubGlobal("fetch", fetchMock);

    const { getInstallationToken } = await import("../app-auth.js");
    const token = await getInstallationToken(152797674);

    expect(token).toBe("installation-token-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.github.com/app/installations/152797674/access_tokens");
    expect(init.method).toBe("POST");

    const authHeader = init.headers.Authorization as string;
    const jwt = authHeader.replace("Bearer ", "");
    const claims = decodeJwt(jwt);
    expect(claims.iss).toBe("4541146");
    expect((claims.exp as number) - (claims.iat as number)).toBeLessThanOrEqual(600);
  });

  it("returns the cached token on a second call within TTL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: "installation-token-2", expires_at: new Date(Date.now() + 3600_000).toISOString() })
    });
    vi.stubGlobal("fetch", fetchMock);

    const { getInstallationToken } = await import("../app-auth.js");
    await getInstallationToken(999);
    await getInstallationToken(999);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refetches when fewer than 5 minutes remain on the cached token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: "expiring-soon", expires_at: new Date(Date.now() + 60_000).toISOString() })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: "fresh-token", expires_at: new Date(Date.now() + 3600_000).toISOString() })
      });
    vi.stubGlobal("fetch", fetchMock);

    const { getInstallationToken } = await import("../app-auth.js");
    const first = await getInstallationToken(42);
    const second = await getInstallationToken(42);

    expect(first).toBe("expiring-soon");
    expect(second).toBe("fresh-token");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws on a non-OK token response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => "Bad credentials" })
    );

    const { getInstallationToken } = await import("../app-auth.js");
    await expect(getInstallationToken(1)).rejects.toThrow("GitHub installation token request failed: 401");
  });

  it("throws when GITHUB_APP_ID is not configured", async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("GITHUB_APP_KEY", pemBody);
    const { getInstallationToken } = await import("../app-auth.js");
    await expect(getInstallationToken(1)).rejects.toThrow("GITHUB_APP_ID is not configured");
  });

  it("throws when GITHUB_APP_KEY is not configured", async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("GITHUB_APP_ID", "4541146");
    const { getInstallationToken } = await import("../app-auth.js");
    await expect(getInstallationToken(1)).rejects.toThrow("GITHUB_APP_KEY is not configured");
  });
});
