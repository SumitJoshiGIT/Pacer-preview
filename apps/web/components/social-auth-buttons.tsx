"use client";

import { authClient } from "../lib/auth-client";
import { Button } from "./ui/button";
import { GoogleIcon, GithubIcon } from "./provider-icon";

export function SocialAuthButtons() {
  async function signInWith(provider: "google" | "github") {
    // Must be absolute: Better Auth resolves/redirects a relative callbackURL
    // against the API's own origin (it's the API that issues the final
    // redirect after the provider round-trip), not wherever the browser
    // happened to be when this was called — a relative "/dashboard" would
    // silently land the user on the API server, not this app.
    await authClient.signIn.social({
      provider,
      callbackURL: `${window.location.origin}/dashboard`,
    });
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" className="w-full" onClick={() => signInWith("google")}>
        <GoogleIcon />
        Continue with Google
      </Button>
      <Button type="button" variant="outline" className="w-full" onClick={() => signInWith("github")}>
        <GithubIcon />
        Continue with GitHub
      </Button>
    </div>
  );
}
