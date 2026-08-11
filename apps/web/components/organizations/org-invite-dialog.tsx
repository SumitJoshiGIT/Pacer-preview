"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UserSearchCombobox } from "@/components/user-search-combobox";
import { ApiError } from "@/lib/api-client";
import { createOrgInvitation, invitationKeys } from "@/lib/invitations-api";
import type { OrgRole } from "@/lib/org-members-api";
import type { User } from "@/lib/users-api";

const ORG_ROLES: OrgRole[] = ["admin", "lead", "developer"];

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

interface OrgInviteDialogProps {
  orgId: string;
  orgName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing member ids — hidden from search results, they're already in. */
  existingMemberIds: string[];
}

/**
 * Creates a pending org invitation — this does NOT add the user immediately.
 * They confirm from their own inbox (POST /invitations/:id/accept) before
 * org_members actually gets the row. See invitation.service.ts.
 */
export function OrgInviteDialog({ orgId, orgName, open, onOpenChange, existingMemberIds }: OrgInviteDialogProps) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<OrgRole>("developer");
  const [error, setError] = useState<string | null>(null);

  const inviteMutation = useMutation({
    mutationFn: () => createOrgInvitation(orgId, { userId: user!.id, role }),
    onSuccess: async () => {
      // .mine is the invitee's own inbox (irrelevant to this browser unless
      // you invited yourself); .byOrg(orgId) is what actually drives this
      // org's Members tab — see OrgDetailSection's MembersTab.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: invitationKeys.mine }),
        queryClient.invalidateQueries({ queryKey: invitationKeys.byOrg(orgId) }),
      ]);
      toast.success(`Invited ${user!.name}`);
      reset();
      onOpenChange(false);
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  function reset() {
    setUser(null);
    setRole("developer");
    setError(null);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite to {orgName}</DialogTitle>
          <DialogDescription>
            They'll get a notification (and an email) and need to confirm before they're a member.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Person</Label>
            <UserSearchCombobox value={user} onSelect={setUser} excludeUserIds={existingMemberIds} />
          </div>

          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as OrgRole)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORG_ROLES.map((r) => (
                  <SelectItem key={r} value={r} className="capitalize">
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button disabled={!user || inviteMutation.isPending} onClick={() => inviteMutation.mutate()}>
            {inviteMutation.isPending ? "Sending..." : "Send invite"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
