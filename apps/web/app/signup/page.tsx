"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { authClient } from "../../lib/auth-client";
import { SocialAuthButtons } from "../../components/social-auth-buttons";
import { MagicLinkForm } from "../../components/magic-link-form";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Label } from "../../components/ui/label";
import { Input } from "../../components/ui/input";
import { Button } from "../../components/ui/button";

export default function SignupPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Password sign-up no longer creates a session directly — Better Auth's
  // requireEmailVerification withholds it until the emailed link is
  // clicked, same proof-of-ownership magic link gets implicitly. This state
  // replaces the old immediate router.push("/dashboard").
  const [submitted, setSubmitted] = useState(false);

  // Same reasoning as login/page.tsx: an already signed-in visitor shouldn't
  // be able to resubmit a sign-up/sign-in form and mint a redundant session.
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
    setIsSubmitting(true);

    const { error: signUpError } = await authClient.signUp.email({
      name,
      email,
      password,
      callbackURL: `${window.location.origin}/dashboard`,
    });

    setIsSubmitting(false);

    if (signUpError) {
      setError(signUpError.message ?? "Could not create account");
      return;
    }

    setSubmitted(true);
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Sign up</CardTitle>
        </CardHeader>
        <CardContent>
          {submitted ? (
            <p className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              <Mail className="size-4 shrink-0 text-primary" />
              Check {email} to verify your account and finish signing up.
            </p>
          ) : (
            <>
              <SocialAuthButtons />

              <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" />
                or email me a link
                <div className="h-px flex-1 bg-border" />
              </div>

              <MagicLinkForm />

              <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" />
                or set a password
                <div className="h-px flex-1 bg-border" />
              </div>

              <form className="space-y-4" onSubmit={handleSubmit}>
                <div className="space-y-1.5">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    type="text"
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>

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
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>

                {error && <p className="text-sm text-destructive">{error}</p>}

                <Button type="submit" disabled={isSubmitting} className="w-full">
                  {isSubmitting ? "Creating account..." : "Sign up"}
                </Button>
              </form>

              <p className="mt-4 text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link href="/login" className="text-primary hover:underline">
                  Log in
                </Link>
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
