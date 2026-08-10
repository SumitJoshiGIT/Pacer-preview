import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  // Relative, not apps/api's absolute URL: this resolves against whatever
  // origin the page itself is served from, and next.config.ts's rewrite
  // proxies it through to apps/api server-side. That's what makes Better
  // Auth's cookies first-party to this app's own domain instead of a
  // cross-site cookie apps/api would otherwise need the browser to keep.
  baseURL: "/api/v1/auth",
  // Unlike signIn.email/social (core actions available on any client),
  // plugin-provided methods — authClient.signIn.magicLink here — only exist
  // if the matching client plugin is registered, mirroring the server's
  // magicLink() plugin in better-auth.instance.ts.
  plugins: [magicLinkClient()],
});
