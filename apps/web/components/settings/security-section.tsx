"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { authClient } from "../../lib/auth-client";
import { useLinkedAccounts } from "../../lib/use-linked-accounts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";

export function SecuritySection() {
  const { accounts } = useLinkedAccounts();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("saving");
    setError(null);

    const { error: changeError } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions
    });

    if (changeError) {
      const message = changeError.message ?? "Could not change password";
      setStatus("idle");
      setError(message);
      toast.error(message);
      return;
    }

    setStatus("saved");
    setCurrentPassword("");
    setNewPassword("");
    toast.success("Password changed");
  }

  // Still loading — render nothing rather than flash the "no password"
  // state for accounts that do have one.
  if (accounts === null) {
    return null;
  }

  const hasPassword = accounts.some((account) => account.providerId === "credential");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          {hasPassword ? "Change your password." : "This account signs in via Google or GitHub."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!hasPassword ? (
          <p className="text-sm text-muted-foreground">
            No password is set up for this account — sign in with the same provider you used to sign up.
          </p>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <Label htmlFor="current-password">Current password</Label>
              <Input
                id="current-password"
                type="password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>

            <Label className="flex items-center gap-2 font-normal text-muted-foreground">
              <Checkbox
                checked={revokeOtherSessions}
                onCheckedChange={(checked) => setRevokeOtherSessions(checked === true)}
              />
              Sign out of other devices
            </Label>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button
              type="submit"
              size="sm"
              disabled={status === "saving" || !currentPassword || newPassword.length < 8}
            >
              {status === "saving" ? "Changing..." : status === "saved" ? "Changed" : "Change password"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
