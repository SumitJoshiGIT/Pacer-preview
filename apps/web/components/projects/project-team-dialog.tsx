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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserSearchCombobox } from "@/components/user-search-combobox";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import {
  listProjectMembers,
  projectMemberKeys,
  removeProjectMember,
  updateProjectMemberRole,
  SUGGESTED_PROJECT_ROLES,
  type ProjectMember,
} from "@/lib/project-members-api";
import { createProjectInvitation, invitationKeys } from "@/lib/invitations-api";
import { listTeams, teamKeys, type Team } from "@/lib/teams-api";
import {
  grantProjectTeam,
  listProjectTeams,
  projectTeamKeys,
  revokeProjectTeam,
  updateProjectTeamGrant,
  type ProjectTeam,
} from "@/lib/project-teams-api";
import type { User } from "@/lib/users-api";
import type { Project } from "@/lib/projects-api";

interface ProjectTeamDialogProps {
  project: Project | null;
  onOpenChange: (open: boolean) => void;
}

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

const EMPTY_MEMBERS: ProjectMember[] = [];
const EMPTY_GRANTS: ProjectTeam[] = [];
const EMPTY_TEAMS: Team[] = [];

export function ProjectTeamDialog({ project, onOpenChange }: ProjectTeamDialogProps) {
  return (
    <Dialog open={project !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Access — {project?.name}</DialogTitle>
          <DialogDescription>
            Grant a team access in bulk, or invite an individual directly — including someone outside the organization.
          </DialogDescription>
        </DialogHeader>

        {project && (
          <Tabs defaultValue="members">
            <TabsList>
              <TabsTrigger value="members">Members</TabsTrigger>
              <TabsTrigger value="teams">Teams</TabsTrigger>
            </TabsList>
            <TabsContent value="members" className="mt-3">
              <MembersPanel project={project} />
            </TabsContent>
            <TabsContent value="teams" className="mt-3">
              <TeamsPanel project={project} />
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MembersPanel({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const usersPicker = useUsersPicker();
  const users = usersPicker.data?.items ?? [];
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const membersQuery = useQuery({
    queryKey: projectMemberKeys.list(project.id),
    queryFn: () => listProjectMembers(project.id),
  });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  const [inviteUser, setInviteUser] = useState<User | null>(null);
  const [inviteRole, setInviteRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Draft edits keyed by userId — synced from fetched members, only sent on
  // explicit "Save" (not autosaved on every keystroke).
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(members.map((m) => [m.userId, m.role])));
  }, [members]);

  function invalidateMembers() {
    return queryClient.invalidateQueries({ queryKey: projectMemberKeys.list(project.id) });
  }

  const inviteMutation = useMutation({
    mutationFn: () => createProjectInvitation(project.id, { userId: inviteUser!.id, role: inviteRole.trim() }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: invitationKeys.mine });
      setInviteUser(null);
      setInviteRole("");
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      updateProjectMemberRole(project.id, userId, { role }),
    onSuccess: () => invalidateMembers(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeProjectMember(project.id, userId),
    onSuccess: () => invalidateMembers(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <div className="space-y-3">
      {membersQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : members.length === 0 ? (
        <p className="text-sm text-muted-foreground">No direct members yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {members.map((member) => {
            const user = usersById.get(member.userId);
            const draft = drafts[member.userId] ?? member.role;
            const dirty = draft !== member.role;
            return (
              <li key={member.userId} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user?.name ?? member.userId}</p>
                  {user && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
                </div>
                <Input
                  value={draft}
                  onChange={(event) => setDrafts((prev) => ({ ...prev, [member.userId]: event.target.value }))}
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

      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-xs text-muted-foreground">
          Invite anyone by name, email, or handle — they don't need to already be in the organization. They confirm
          from their own inbox before they get access.
        </p>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <UserSearchCombobox
              value={inviteUser}
              onSelect={setInviteUser}
              excludeUserIds={members.map((m) => m.userId)}
              placeholder="Search by name, email, or handle..."
            />
          </div>
          <Input
            value={inviteRole}
            onChange={(event) => setInviteRole(event.target.value)}
            list="project-role-suggestions"
            placeholder="Role"
            className="w-32"
            maxLength={64}
          />
          <Button
            size="icon"
            disabled={!inviteUser || !inviteRole.trim() || inviteMutation.isPending}
            onClick={() => inviteMutation.mutate()}
            aria-label="Invite to project"
          >
            <UserPlus className="size-4" />
          </Button>
        </div>
        <datalist id="project-role-suggestions">
          {SUGGESTED_PROJECT_ROLES.map((role) => (
            <option key={role} value={role} />
          ))}
        </datalist>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}

function TeamsPanel({ project }: { project: Project }) {
  const queryClient = useQueryClient();

  const orgTeamsQuery = useQuery({ queryKey: teamKeys.list(project.orgId), queryFn: () => listTeams(project.orgId) });
  const orgTeams = orgTeamsQuery.data ?? EMPTY_TEAMS;
  const teamsById = useMemo(() => new Map(orgTeams.map((t) => [t.id, t])), [orgTeams]);

  const grantsQuery = useQuery({
    queryKey: projectTeamKeys.list(project.id),
    queryFn: () => listProjectTeams(project.id),
  });
  const grants = grantsQuery.data ?? EMPTY_GRANTS;

  const eligibleTeams = useMemo(() => {
    const grantedIds = new Set(grants.map((g) => g.teamId));
    return orgTeams.filter((t) => !grantedIds.has(t.id));
  }, [orgTeams, grants]);

  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [newRole, setNewRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(grants.map((g) => [g.teamId, g.role])));
  }, [grants]);

  function invalidateGrants() {
    return queryClient.invalidateQueries({ queryKey: projectTeamKeys.list(project.id) });
  }

  const grantMutation = useMutation({
    mutationFn: () => grantProjectTeam(project.id, { teamId: selectedTeamId, role: newRole.trim() }),
    onSuccess: async () => {
      await invalidateGrants();
      setSelectedTeamId("");
      setNewRole("");
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ teamId, role }: { teamId: string; role: string }) =>
      updateProjectTeamGrant(project.id, teamId, { role }),
    onSuccess: () => invalidateGrants(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  const revokeMutation = useMutation({
    mutationFn: (teamId: string) => revokeProjectTeam(project.id, teamId),
    onSuccess: () => invalidateGrants(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Every current and future member of a granted team inherits its role here — this isn't a one-time copy.
      </p>

      {grantsQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : grants.length === 0 ? (
        <p className="text-sm text-muted-foreground">No teams have access to this project yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {grants.map((grant) => {
            const team = teamsById.get(grant.teamId);
            const draft = drafts[grant.teamId] ?? grant.role;
            const dirty = draft !== grant.role;
            return (
              <li key={grant.teamId} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
                <p className="min-w-0 flex-1 truncate text-sm font-medium">{team?.name ?? grant.teamId}</p>
                <Input
                  value={draft}
                  onChange={(event) => setDrafts((prev) => ({ ...prev, [grant.teamId]: event.target.value }))}
                  list="project-team-role-suggestions"
                  className="h-8 w-36"
                  maxLength={64}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!dirty || !draft.trim() || updateMutation.isPending}
                  onClick={() => updateMutation.mutate({ teamId: grant.teamId, role: draft.trim() })}
                >
                  Save
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => revokeMutation.mutate(grant.teamId)}
                  disabled={revokeMutation.isPending}
                  aria-label={`Revoke ${team?.name ?? grant.teamId}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <Select value={selectedTeamId} onValueChange={setSelectedTeamId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a team" />
            </SelectTrigger>
            <SelectContent>
              {eligibleTeams.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={newRole}
            onChange={(event) => setNewRole(event.target.value)}
            list="project-team-role-suggestions"
            placeholder="Role"
            className="w-32"
            maxLength={64}
          />
          <Button
            size="icon"
            disabled={!selectedTeamId || !newRole.trim() || grantMutation.isPending}
            onClick={() => grantMutation.mutate()}
            aria-label="Grant team access"
          >
            <UserPlus className="size-4" />
          </Button>
        </div>
        <datalist id="project-team-role-suggestions">
          {SUGGESTED_PROJECT_ROLES.map((role) => (
            <option key={role} value={role} />
          ))}
        </datalist>
        {orgTeams.length === 0 && !orgTeamsQuery.isLoading && (
          <p className="text-xs text-muted-foreground">No teams in this organization yet — create one first.</p>
        )}
        {orgTeams.length > 0 && eligibleTeams.length === 0 && (
          <p className="text-xs text-muted-foreground">Every team already has access to this project.</p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
