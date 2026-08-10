import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  // Relative in the browser: resolves against whatever origin the page
  // itself is served from, and next.config.ts's rewrite proxies it through
  // to apps/api server-side — that's what makes Better Auth's cookies
  // first-party to this app's own domain instead of a cross-site cookie
  // apps/api would otherwise need the browser to keep. Needs an absolute
  // fallback for the server: createAuthClient() runs at module load, which
  // Next.js also executes in Node during `next build`'s prerender pass
  // (e.g. rendering the shared layout that pulls in SocialAuthButtons) —
  // no `window` exists there to resolve a relative URL against, and Better
  // Auth's client constructs a real URL object from this value immediately,
  // which throws on a bare relative string outside a browser (broke the
  // build: "Invalid base URL: /api/v1/auth"). The server-side value is
  // never actually dereferenced — nothing calls authClient during
  // SSR/prerender, only from client-side interaction — so its exact origin
  // doesn't matter, it only has to be a syntactically valid URL.
  baseURL: typeof window !== "undefined" ? "/api/v1/auth" : "http://localhost/api/v1/auth",
  // Unlike signIn.email/social (core actions available on any client),
  // plugin-provided methods — authClient.signIn.magicLink here — only exist
  // if the matching client plugin is registered, mirroring the server's
  // magicLink() plugin in better-auth.instance.ts.
  plugins: [magicLinkClient()],
});
