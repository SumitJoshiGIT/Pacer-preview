"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { ApiError } from "../../lib/api-client";
import { getMe, updateMe, userKeys } from "../../lib/users-api";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

// Separate from ProfileSection (name/email, via Better Auth's own
// authClient.updateUser) on purpose: handle isn't a client-settable field
// on the Better Auth side (additionalFields.handle has input: false there),
// so it goes through this business-API route (users-api.ts's getMe/updateMe)
// instead of Better Auth's session/update-user flow.
export function HandleSection() {
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: userKeys.me, queryFn: getMe });
  const [handle, setHandle] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (meQuery.data?.handle !== undefined) {
      setHandle(meQuery.data.handle);
    }
  }, [meQuery.data?.handle]);

  const updateMutation = useMutation({
    mutationFn: () => updateMe({ handle }),
    onSuccess: async (user) => {
      await queryClient.invalidateQueries({ queryKey: userKeys.me });
      setHandle(user.handle);
      setStatus("saved");
      toast.success("Handle updated");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setStatus("error");
      setError(message);
      toast.error(message);
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("saving");
    setError(null);
    updateMutation.mutate();
  }

  async function copyHandle() {
    await navigator.clipboard.writeText(handle);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!meQuery.data) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Handle</CardTitle>
        <CardDescription>Your unique, searchable id — this is how other people find and invite you.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="user-handle">Handle</Label>
            <div className="flex gap-2">
              <Input
                id="user-handle"
                value={handle}
                onChange={(event) => {
                  setHandle(event.target.value);
                  setStatus("idle");
                }}
                pattern="^[a-z0-9-]+$"
                minLength={3}
                maxLength={30}
              />
              <Button type="button" variant="outline" onClick={copyHandle}>
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Lowercase letters, numbers, and hyphens only.</p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" size="sm" disabled={status === "saving" || handle.trim().length < 3 || handle === meQuery.data.handle}>
            {status === "saving" ? "Saving..." : status === "saved" ? "Saved" : "Save changes"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
