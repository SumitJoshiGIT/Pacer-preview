import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  // Computed from window.location.origin, not a bare relative string: this
  // still resolves to whatever origin the page itself is served from (so
  // next.config.ts's rewrite proxies it through to apps/api server-side,
  // keeping Better Auth's cookies first-party), but Better Auth's own
  // internal validation (utils/url.ts's assertHasProtocol) does
  // `new URL(baseURL)` with no base argument — unlike fetch()/<a href>,
  // the bare URL constructor never implicitly resolves a relative string
  // against window.location, in a browser or otherwise, so a plain
  // "/api/v1/auth" throws "Invalid base URL" unconditionally. Needs an
  // absolute fallback for the server too: createAuthClient() runs at
  // module load, which Next.js also executes in Node during `next build`'s
  // prerender pass (e.g. rendering the shared layout that pulls in
  // SocialAuthButtons) — no `window` exists there at all. That server-side
  // value is never actually dereferenced — nothing calls authClient during
  // SSR/prerender, only from client-side interaction — so its exact origin
  // doesn't matter, it only has to be a syntactically valid URL.
  baseURL: typeof window !== "undefined" ? `${window.location.origin}/api/v1/auth` : "http://localhost/api/v1/auth",
  // Unlike signIn.email/social (core actions available on any client),
  // plugin-provided methods — authClient.signIn.magicLink here — only exist
  // if the matching client plugin is registered, mirroring the server's
  // magicLink() plugin in better-auth.instance.ts.
  plugins: [magicLinkClient()],
});
