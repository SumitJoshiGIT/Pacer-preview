import type { NextConfig } from "next";

// Server-side only (no NEXT_PUBLIC_ prefix) — read by the rewrite below, at
// build/runtime, never inlined into the client bundle.
const apiOrigin = process.env.API_ORIGIN ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Proxies Better Auth's routes through this app's own origin instead of
  // apps/api's. apps/web (Vercel) and apps/api (Render) are different
  // registrable domains, so a cookie set directly by apps/api is a
  // third-party cookie from the browser's perspective — unreliable to keep
  // across the OAuth provider round trip and, worse, across a plain
  // fetch("/api/v1/auth/token") from this app afterward (see
  // .dev/errors-frontend-auth-integration.md #11). Routing through this
  // rewrite makes every Better Auth cookie first-party to this domain
  // instead. Scoped to just /api/v1/auth — every other business route
  // already authenticates via a Bearer JWT (lib/api-client.ts), which isn't
  // cookie-based at all, so there's nothing for those routes to gain here.
  async rewrites() {
    return [
      {
        source: "/api/v1/auth/:path*",
        destination: `${apiOrigin}/api/v1/auth/:path*`,
      },
    ];
  },
};

export default nextConfig;
