"use client";

import { useMemo, useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import { listOrgMembers, orgMemberKeys } from "@/lib/org-members-api";
import { addTeamMember, listTeamMembers, removeTeamMember, teamKeys, type TeamMember } from "@/lib/teams-api";
import type { Team } from "@/lib/teams-api";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

const EMPTY_MEMBERS: TeamMember[] = [];

interface TeamMembersDialogProps {
  team: Team | null;
  onOpenChange: (open: boolean) => void;
}

// Adding to a team is direct/instant (no invitation, unlike org/project
// membership) — the target must already be an org member (server-enforced),
// so this picks from the org's known roster rather than the global
// UserSearchCombobox, same reasoning use-users-picker.ts's comment gives.
export function TeamMembersDialog({ team, onOpenChange }: TeamMembersDialogProps) {
  const queryClient = useQueryClient();
  const usersPicker = useUsersPicker();
  const users = usersPicker.data?.items ?? [];
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const [selectedUserId, setSelectedUserId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const orgMembersQuery = useQuery({
    queryKey: orgMemberKeys.list(team?.orgId ?? "none"),
    queryFn: () => listOrgMembers(team!.orgId),
    enabled: team !== null,
  });
  const orgMembers = orgMembersQuery.data ?? [];

  const membersQuery = useQuery({
    queryKey: teamKeys.members(team?.id ?? "none"),
    queryFn: () => listTeamMembers(team!.id),
    enabled: team !== null,
  });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  const eligibleOrgMembers = useMemo(() => {
    const memberIds = new Set(members.map((m) => m.userId));
    return orgMembers.filter((m) => !memberIds.has(m.userId));
  }, [orgMembers, members]);

  function invalidate() {
    if (!team) return Promise.resolve();
    return queryClient.invalidateQueries({ queryKey: teamKeys.members(team.id) });
  }

  const addMutation = useMutation({
    mutationFn: () => addTeamMember(team!.id, { userId: selectedUserId }),
    onSuccess: async () => {
      const addedName = usersById.get(selectedUserId)?.name;
      await invalidate();
      setSelectedUserId("");
      setError(null);
      toast.success(addedName ? `Added ${addedName} to ${team!.name}` : "Member added");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeTeamMember(team!.id, userId),
    onSuccess: (_data, userId) => {
      const removedName = usersById.get(userId)?.name;
      invalidate();
      toast.success(removedName ? `Removed ${removedName} from ${team!.name}` : "Member removed");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  return (
    <Dialog
      open={team !== null}
      onOpenChange={(open) => {
        if (!open) {
          setSelectedUserId("");
          setError(null);
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{team?.name} members</DialogTitle>
          <DialogDescription>Org members on this team — inherits whatever role this team is granted on a project.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {membersQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-8 w-full animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No members on this team yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {members.map((member) => {
                const user = usersById.get(member.userId);
                return (
                  <li
                    key={member.userId}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{user?.name ?? member.userId}</p>
                      {user && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => removeMutation.mutate(member.userId)}
                      disabled={removeMutation.isPending}
                      aria-label={`Remove ${user?.name ?? member.userId}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center gap-2">
            <Select value={selectedUserId} onValueChange={setSelectedUserId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select an org member" />
              </SelectTrigger>
              <SelectContent>
                {eligibleOrgMembers.map((m) => {
                  const user = usersById.get(m.userId);
                  return (
                    <SelectItem key={m.userId} value={m.userId}>
                      {user?.name ?? m.userId}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <Button
              size="icon"
              disabled={!selectedUserId || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              aria-label="Add team member"
            >
              <UserPlus className="size-4" />
            </Button>
          </div>
          {orgMembers.length > 0 && eligibleOrgMembers.length === 0 && (
            <p className="text-xs text-muted-foreground">Every organization member is already on this team.</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
