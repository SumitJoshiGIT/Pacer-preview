"use client";

import { useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { authClient } from "../lib/auth-client";
import { Input } from "./ui/input";
import { Button } from "./ui/button";

export function MagicLinkForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("sending");
    setError(null);

    // Absolute, same reason as SocialAuthButtons: Better Auth resolves this
    // against the API's own origin, not the browser's current page.
    const { error: sendError } = await authClient.signIn.magicLink({
      email,
      callbackURL: `${window.location.origin}/dashboard`,
    });

    if (sendError) {
      setStatus("error");
      setError(sendError.message ?? "Could not send the link");
      return;
    }

    setStatus("sent");
  }

  if (status === "sent") {
    return (
      <p className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        <Mail className="size-4 shrink-0 text-primary" />
        Check {email} for a sign-in link.
      </p>
    );
  }

  return (
    <form className="space-y-2" onSubmit={handleSubmit}>
      <div className="flex gap-2">
        <Input
          type="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="outline" disabled={status === "sending"} className="shrink-0">
          {status === "sending" ? "Sending..." : "Email me a link"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
