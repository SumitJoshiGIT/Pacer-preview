"use client";

import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "../../lib/auth-client";
import { useLinkedAccounts } from "../../lib/use-linked-accounts";
import { GoogleIcon, GithubIcon } from "../provider-icon";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

const OAUTH_PROVIDERS = [
  { id: "google", label: "Google", Icon: GoogleIcon },
  { id: "github", label: "GitHub", Icon: GithubIcon }
] as const;

export function ConnectedAccountsSection() {
  const { accounts, refetch } = useLinkedAccounts();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleConnect(provider: "google" | "github") {
    await authClient.linkSocial({ provider, callbackURL: `${window.location.origin}/dashboard/settings` });
  }

  async function handleDisconnect(providerId: string) {
    setPending(providerId);
    setError(null);

    const { error: unlinkError } = await authClient.unlinkAccount({ providerId });

    setPending(null);
    if (unlinkError) {
      const message = unlinkError.message ?? "Could not disconnect this account";
      setError(message);
      toast.error(message);
      return;
    }
    await refetch();
    toast.success("Account disconnected");
  }

  if (accounts === null) {
    return null;
  }

  // Better Auth itself refuses to unlink the only remaining account
  // (FAILED_TO_UNLINK_LAST_ACCOUNT) — disabling the button ahead of that is
  // just avoiding a request that's already known to fail.
  const canDisconnect = accounts.length > 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected accounts</CardTitle>
        <CardDescription>Providers you can use to sign in.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {OAUTH_PROVIDERS.map(({ id, label, Icon }) => {
          const linked = accounts.find((account) => account.providerId === id);

          return (
            <div key={id} className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <Icon />
                <span className="text-sm">{label}</span>
                {linked && (
                  <Badge variant="outline" className="text-success">
                    Connected
                  </Badge>
                )}
              </div>

              {linked ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!canDisconnect || pending === id}
                  onClick={() => handleDisconnect(id)}
                >
                  {pending === id ? "Disconnecting..." : "Disconnect"}
                </Button>
              ) : (
                <Button type="button" variant="outline" size="sm" onClick={() => handleConnect(id)}>
                  Connect
                </Button>
              )}
            </div>
          );
        })}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
