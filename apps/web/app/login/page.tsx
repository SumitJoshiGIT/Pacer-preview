"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "../../lib/auth-client";
import { SocialAuthButtons } from "../../components/social-auth-buttons";
import { MagicLinkForm } from "../../components/magic-link-form";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Label } from "../../components/ui/label";
import { Input } from "../../components/ui/input";
import { Button } from "../../components/ui/button";

export default function LoginPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Set only when sign-in fails specifically because the account hasn't
  // clicked its verification link yet (requireEmailVerification) — offers a
  // resend instead of just reprinting the generic error.
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendStatus, setResendStatus] = useState<"idle" | "sending" | "sent">("idle");

  // Already signed in (e.g. followed a stale /login link, or hit back after
  // logging in elsewhere): bounce to the dashboard instead of leaving the
  // form submittable — submitting again would mint an extra session row for
  // no reason, since Better Auth doesn't dedupe sign-ins for an already
  // signed-in browser.
  useEffect(() => {
    if (!sessionPending && session) {
      router.replace("/dashboard");
    }
  }, [sessionPending, session, router]);

  if (sessionPending || session) {
    return null;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    setResendStatus("idle");
    setIsSubmitting(true);

    const { error: signInError } = await authClient.signIn.email({ email, password });

    setIsSubmitting(false);

    if (signInError) {
      if (signInError.message === "Email not verified") {
        setUnverifiedEmail(email);
        return;
      }
      setError(signInError.message ?? "Invalid email or password");
      return;
    }

    router.push("/dashboard");
  }

  async function handleResend() {
    if (!unverifiedEmail) return;
    setResendStatus("sending");
    await authClient.sendVerificationEmail({
      email: unverifiedEmail,
      callbackURL: `${window.location.origin}/dashboard`,
    });
    setResendStatus("sent");
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Log in</CardTitle>
        </CardHeader>
        <CardContent>
          <SocialAuthButtons />

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or email me a link
            <div className="h-px flex-1 bg-border" />
          </div>

          <MagicLinkForm />

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or use a password
            <div className="h-px flex-1 bg-border" />
          </div>

          {unverifiedEmail ? (
            <div className="space-y-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm">
              <p className="text-warning">
                {unverifiedEmail} hasn't been verified yet. Check your inbox for the link, or resend it below.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={resendStatus !== "idle"}
                onClick={handleResend}
              >
                {resendStatus === "sending" ? "Sending..." : resendStatus === "sent" ? "Sent" : "Resend email"}
              </Button>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>

              {error && <p className="text-sm text-destructive">{error}</p>}

              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? "Logging in..." : "Log in"}
              </Button>
            </form>
          )}

          <p className="mt-4 text-sm text-muted-foreground">
            No account?{" "}
            <Link href="/signup" className="text-primary hover:underline">
              Sign up
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
