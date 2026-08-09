import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const authClient = createAuthClient({
  baseURL: `${apiBaseUrl}/api/v1/auth`,
  // Unlike signIn.email/social (core actions available on any client),
  // plugin-provided methods — authClient.signIn.magicLink here — only exist
  // if the matching client plugin is registered, mirroring the server's
  // magicLink() plugin in better-auth.instance.ts.
  plugins: [magicLinkClient()],
});
