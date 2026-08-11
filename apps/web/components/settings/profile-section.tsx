"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { authClient } from "../../lib/auth-client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Button } from "../ui/button";

export function ProfileSection() {
  const { data: session } = authClient.useSession();
  const [name, setName] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  // Better Auth's own session hook is the source of truth for the current
  // name — sync the editable field whenever it (re)loads rather than
  // hardcoding an initial value that could go stale.
  useEffect(() => {
    if (session?.user.name !== undefined) {
      setName(session.user.name);
    }
  }, [session?.user.name]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("saving");
    setError(null);

    const { error: updateError } = await authClient.updateUser({ name });

    if (updateError) {
      const message = updateError.message ?? "Could not update profile";
      setStatus("error");
      setError(message);
      toast.error(message);
      return;
    }

    setStatus("saved");
    toast.success("Profile updated");
  }

  if (!session) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>Your name and email address.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Name</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setStatus("idle");
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-email">Email</Label>
            <Input id="profile-email" value={session.user.email} disabled />
            <p className="text-xs text-muted-foreground">Changing your email isn't supported yet.</p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" size="sm" disabled={status === "saving" || !name.trim() || name === session.user.name}>
            {status === "saving" ? "Saving..." : status === "saved" ? "Saved" : "Save changes"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
