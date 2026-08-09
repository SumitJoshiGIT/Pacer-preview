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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import { listOrgMembers, orgMemberKeys } from "@/lib/org-members-api";
import {
  addProjectMember,
  listProjectMembers,
  projectMemberKeys,
  removeProjectMember,
  updateProjectMemberRole,
  SUGGESTED_PROJECT_ROLES,
  type ProjectMember,
} from "@/lib/project-members-api";
import type { Project } from "@/lib/projects-api";

interface ProjectTeamDialogProps {
  project: Project | null;
  onOpenChange: (open: boolean) => void;
}

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

const EMPTY_MEMBERS: ProjectMember[] = [];

export function ProjectTeamDialog({ project, onOpenChange }: ProjectTeamDialogProps) {
  const queryClient = useQueryClient();
  const usersPicker = useUsersPicker();
  const users = usersPicker.data?.items ?? [];
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const orgMembersQuery = useQuery({
    queryKey: orgMemberKeys.list(project?.orgId ?? "none"),
    queryFn: () => listOrgMembers(project!.orgId),
    enabled: project !== null,
  });
  const orgMembers = orgMembersQuery.data ?? [];

  const membersQuery = useQuery({
    queryKey: projectMemberKeys.list(project?.id ?? "none"),
    queryFn: () => listProjectMembers(project!.id),
    enabled: project !== null,
  });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  const eligibleOrgMembers = useMemo(() => {
    const memberIds = new Set(members.map((m) => m.userId));
    return orgMembers.filter((m) => !memberIds.has(m.userId));
  }, [orgMembers, members]);

  const [selectedUserId, setSelectedUserId] = useState("");
  const [newRole, setNewRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Draft edits keyed by userId — synced from fetched members, only sent on
  // explicit "Save" (not autosaved on every keystroke).
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(members.map((m) => [m.userId, m.role])));
  }, [members]);

  function invalidate() {
    if (!project) return Promise.resolve();
    return queryClient.invalidateQueries({ queryKey: projectMemberKeys.list(project.id) });
  }

  const addMutation = useMutation({
    mutationFn: () => addProjectMember(project!.id, { userId: selectedUserId, role: newRole.trim() }),
    onSuccess: async () => {
      await invalidate();
      setSelectedUserId("");
      setNewRole("");
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      updateProjectMemberRole(project!.id, userId, { role }),
    onSuccess: () => invalidate(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeProjectMember(project!.id, userId),
    onSuccess: () => invalidate(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <Dialog
      open={project !== null}
      onOpenChange={(open) => {
        if (!open) {
          setSelectedUserId("");
          setNewRole("");
          setError(null);
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Team — {project?.name}</DialogTitle>
          <DialogDescription>
            Assign organization members to this project and delegate a role to each.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {membersQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No team members yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {members.map((member) => {
                const user = usersById.get(member.userId);
                const draft = drafts[member.userId] ?? member.role;
                const dirty = draft !== member.role;
                return (
                  <li
                    key={member.userId}
                    className="flex items-center gap-2 rounded-md border border-border px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{user?.name ?? member.userId}</p>
                      {user && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
                    </div>
                    <Input
                      value={draft}
                      onChange={(event) =>
                        setDrafts((prev) => ({ ...prev, [member.userId]: event.target.value }))
                      }
                      list="project-role-suggestions"
                      className="h-8 w-36"
                      maxLength={64}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!dirty || !draft.trim() || updateMutation.isPending}
                      onClick={() => updateMutation.mutate({ userId: member.userId, role: draft.trim() })}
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
            <Input
              value={newRole}
              onChange={(event) => setNewRole(event.target.value)}
              list="project-role-suggestions"
              placeholder="Role"
              className="w-36"
              maxLength={64}
            />
            <Button
              size="icon"
              disabled={!selectedUserId || !newRole.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              aria-label="Add team member"
            >
              <UserPlus className="size-4" />
            </Button>
          </div>
          <datalist id="project-role-suggestions">
            {SUGGESTED_PROJECT_ROLES.map((role) => (
              <option key={role} value={role} />
            ))}
          </datalist>
          {orgMembers.length === 0 && !orgMembersQuery.isLoading && (
            <p className="text-xs text-muted-foreground">
              No organization members yet — add members to the organization first.
            </p>
          )}
          {orgMembers.length > 0 && eligibleOrgMembers.length === 0 && (
            <p className="text-xs text-muted-foreground">Every organization member is already on this team.</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
