"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

// Mirrors UserMenu's own session check (components/user-menu.tsx) so the
// hero CTAs agree with the top nav instead of always pointing at
// /signup+/login regardless of whether the visitor is already authenticated.
export function HomeHeroCta() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return (
      <div className="mt-8 flex justify-center gap-3">
        <div className="h-11 w-32 animate-pulse rounded-md bg-muted" />
        <div className="h-11 w-28 animate-pulse rounded-md bg-muted" />
      </div>
    );
  }

  if (session) {
    return (
      <div className="mt-8 flex justify-center gap-3">
        <Button asChild size="lg">
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-8 flex justify-center gap-3">
      <Button asChild size="lg">
        <Link href="/signup">Get started</Link>
      </Button>
      <Button asChild variant="outline" size="lg">
        <Link href="/login">Log in</Link>
      </Button>
    </div>
  );
}
