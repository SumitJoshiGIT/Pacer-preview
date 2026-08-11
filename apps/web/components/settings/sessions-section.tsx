"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { authClient } from "../../lib/auth-client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

interface Session {
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: Date;
}

function describeDevice(userAgent?: string | null) {
  if (!userAgent) return "Unknown device";
  if (/iphone|ipad/i.test(userAgent)) return "iOS";
  if (/android/i.test(userAgent)) return "Android";
  if (/mac os/i.test(userAgent)) return "macOS";
  if (/windows/i.test(userAgent)) return "Windows";
  if (/linux/i.test(userAgent)) return "Linux";
  return "Unknown device";
}

export function SessionsSection() {
  const { data: currentSession } = authClient.useSession();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    const { data } = await authClient.listSessions();
    setSessions(data ?? []);
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  async function handleRevoke(token: string) {
    setPending(token);
    await authClient.revokeSession({ token });
    setPending(null);
    await refetch();
    toast.success("Session revoked");
  }

  async function handleRevokeOthers() {
    setPending("__others__");
    await authClient.revokeOtherSessions();
    setPending(null);
    await refetch();
    toast.success("Signed out of other devices");
  }

  if (sessions === null) {
    return null;
  }

  const otherSessionsExist = sessions.some((session) => session.token !== currentSession?.session.token);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>Devices currently signed in to your account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {sessions.map((session) => {
          const isCurrent = session.token === currentSession?.session.token;
          return (
            <div
              key={session.token}
              className="flex items-center justify-between rounded-md border border-border px-3 py-2.5"
            >
              <div>
                <div className="flex items-center gap-2 text-sm">
                  {describeDevice(session.userAgent)}
                  {isCurrent && (
                    <Badge variant="outline" className="text-primary">
                      Current
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {session.ipAddress ?? "Unknown IP"} · signed in {session.createdAt.toLocaleDateString()}
                </p>
              </div>

              {!isCurrent && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending === session.token}
                  onClick={() => handleRevoke(session.token)}
                >
                  {pending === session.token ? "Revoking..." : "Revoke"}
                </Button>
              )}
            </div>
          );
        })}

        {otherSessionsExist && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending === "__others__"}
            onClick={handleRevokeOthers}
          >
            {pending === "__others__" ? "Signing out..." : "Sign out of all other devices"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
