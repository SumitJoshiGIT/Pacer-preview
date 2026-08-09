"use client";

import { useEffect, useMemo, useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import {
  addOrgMember,
  listOrgMembers,
  orgMemberKeys,
  removeOrgMember,
  updateOrgMemberRole,
  type OrgRole,
} from "@/lib/org-members-api";
import type { OrgMember } from "@/lib/org-members-api";
import type { Org } from "@/lib/orgs-api";

const ORG_ROLES: OrgRole[] = ["admin", "lead", "developer"];
const EMPTY_MEMBERS: OrgMember[] = [];

interface OrgMembersDialogProps {
  org: Org | null;
  onOpenChange: (open: boolean) => void;
}

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function OrgMembersDialog({ org, onOpenChange }: OrgMembersDialogProps) {
  const queryClient = useQueryClient();
  const usersPicker = useUsersPicker();
  const users = usersPicker.data?.items ?? [];
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedRole, setSelectedRole] = useState<OrgRole>("developer");
  const [error, setError] = useState<string | null>(null);

  const membersQuery = useQuery({
    queryKey: orgMemberKeys.list(org?.id ?? "none"),
    queryFn: () => listOrgMembers(org!.id),
    enabled: org !== null,
  });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  const eligibleUsers = useMemo(() => {
    const memberIds = new Set(members.map((m) => m.userId));
    return users.filter((u) => !memberIds.has(u.id));
  }, [users, members]);

  const [drafts, setDrafts] = useState<Record<string, OrgRole>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(members.map((m) => [m.userId, m.role])));
  }, [members]);

  function invalidate() {
    if (org) return queryClient.invalidateQueries({ queryKey: orgMemberKeys.list(org.id) });
  }

  const addMutation = useMutation({
    mutationFn: () => addOrgMember(org!.id, { userId: selectedUserId, role: selectedRole }),
    onSuccess: async () => {
      await invalidate();
      setSelectedUserId("");
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: OrgRole }) =>
      updateOrgMemberRole(org!.id, userId, { role }),
    onSuccess: () => invalidate(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeOrgMember(org!.id, userId),
    onSuccess: () => invalidate(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <Dialog
      open={org !== null}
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
          <DialogTitle>Members — {org?.name}</DialogTitle>
          <DialogDescription>People in this organization, and the role they hold.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {membersQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-8 w-full animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No members yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {members.map((member) => {
                const user = usersById.get(member.userId);
                const draft = drafts[member.userId] ?? member.role;
                const dirty = draft !== member.role;
                return (
                  <li
                    key={member.userId}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{user?.name ?? member.userId}</p>
                      {user && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Select
                        value={draft}
                        onValueChange={(v) =>
                          setDrafts((prev) => ({ ...prev, [member.userId]: v as OrgRole }))
                        }
                      >
                        <SelectTrigger size="sm" className="w-28">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ORG_ROLES.map((role) => (
                            <SelectItem key={role} value={role} className="capitalize">
                              {role}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!dirty || updateMutation.isPending}
                        onClick={() => updateMutation.mutate({ userId: member.userId, role: draft })}
                      >
                        Save
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => removeMutation.mutate(member.userId)}
                        disabled={removeMutation.isPending}
                        aria-label={`Remove ${user?.name ?? member.userId}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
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
                <SelectValue placeholder="Select a user" />
              </SelectTrigger>
              <SelectContent>
                {eligibleUsers.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as OrgRole)}>
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORG_ROLES.map((role) => (
                  <SelectItem key={role} value={role} className="capitalize">
                    {role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="icon"
              disabled={!selectedUserId || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              aria-label="Add member"
            >
              <UserPlus className="size-4" />
            </Button>
          </div>
          {eligibleUsers.length === 0 && !usersPicker.isLoading && (
            <p className="text-xs text-muted-foreground">Everyone is already a member.</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
