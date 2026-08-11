"use client";

import { useEffect, useMemo, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusChip, type Status } from "@/components/status-chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserSearchCombobox } from "@/components/user-search-combobox";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import { useProjectPermissions } from "@/lib/use-project-permissions";
import {
  listProjectMembers,
  projectMemberKeys,
  removeProjectMember,
  updateProjectMemberRole,
  SUGGESTED_PROJECT_ROLES,
  type ProjectMember,
} from "@/lib/project-members-api";
import {
  createProjectInvitation,
  listProjectInvitations,
  revokeProjectInvitation,
  invitationKeys,
  type Invitation,
} from "@/lib/invitations-api";
import { listTeams, teamKeys, type Team } from "@/lib/teams-api";
import { listRoles, roleKeys, type Role } from "@/lib/roles-api";
import {
  grantProjectTeam,
  listProjectTeams,
  listProjectTeamGrantedMembers,
  projectTeamKeys,
  projectTeamMemberKeys,
  revokeProjectTeam,
  updateProjectTeamGrant,
  type ProjectTeam,
  type ProjectTeamMember,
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
const EMPTY_INVITATIONS: Invitation[] = [];
const EMPTY_TEAM_MEMBERS: ProjectTeamMember[] = [];
const EMPTY_GRANTS: ProjectTeam[] = [];
const EMPTY_TEAMS: Team[] = [];
const EMPTY_ROLES: Role[] = [];

// Sentinel for "no permission role assigned" — Radix Select can't use an
// empty string as an item value.
const NO_ROLE = "none";

type DirectStatus = "accepted" | "invited" | "expired";

const MEMBER_STATUS_CHIP: Record<DirectStatus, { status: Status; label: string }> = {
  accepted: { status: "success", label: "Accepted" },
  invited: { status: "warning", label: "Invited" },
  expired: { status: "neutral", label: "Expired" },
};

interface TeamSource {
  teamId: string;
  teamName: string;
  role: string;
}

// A person can simultaneously be an accepted/invited/expired *direct*
// member AND inherit access via one or more team grants — these are never
// collapsed into a single status (see docs/architecture/access-and-inheritance.md).
// `direct` is at most one of accepted/invited/expired (accept() converts an
// invitation into project_members, so a person is never both at once);
// `teams` is populated independently of `direct` — someone can have team
// access only, a stale direct invitation only, both, or (once accepted)
// just `direct`.
interface MemberRow {
  userId: string;
  direct: { status: DirectStatus; role: string; roleId?: string; invitationId?: string } | null;
  teams: TeamSource[];
}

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
  const permissions = useProjectPermissions(project.id);
  const canManageMembers = permissions.has("project:members:manage");
  const canRevokeInvitations = permissions.has("project:invitations:revoke");
  const usersPicker = useUsersPicker();
  const users = usersPicker.data?.items ?? [];
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const membersQuery = useQuery({
    queryKey: projectMemberKeys.list(project.id),
    queryFn: () => listProjectMembers(project.id),
  });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  const invitationsQuery = useQuery({
    queryKey: invitationKeys.byProject(project.id),
    queryFn: () => listProjectInvitations(project.id),
  });
  const invitations = invitationsQuery.data ?? EMPTY_INVITATIONS;
  const pendingInvitations = invitations.filter((i) => i.status === "pending");
  const acceptedUserIds = new Set(members.map((m) => m.userId));

  // Team-derived access — project_teams grants resolved down to individual
  // people. Nothing in this codebase joined project_teams to team_members
  // before this; without it, someone with access purely via a team grant
  // (or with a *stale* individual invitation alongside real team access)
  // was invisible or misleadingly shown as merely "Invited". See
  // ProjectService.listTeamGrantedMembers and
  // docs/architecture/access-and-inheritance.md.
  const teamMembersQuery = useQuery({
    queryKey: projectTeamMemberKeys.list(project.id),
    queryFn: () => listProjectTeamGrantedMembers(project.id),
  });
  const teamGrantedMembers = teamMembersQuery.data ?? EMPTY_TEAM_MEMBERS;
  const teamSourcesByUser = new Map<string, TeamSource[]>();
  for (const tgm of teamGrantedMembers) {
    const list = teamSourcesByUser.get(tgm.userId) ?? [];
    list.push({ teamId: tgm.teamId, teamName: tgm.teamName, role: tgm.role });
    teamSourcesByUser.set(tgm.userId, list);
  }

  // One direct-status entry per person, not one per invitation ever sent —
  // same reasoning as OrgDetailSection's MembersTab. findByProject orders
  // newest-first, so the first invitation seen per user is their most
  // recent; accepted members always take priority over their own stale
  // invitation rows.
  const latestInvitationByUser = new Map<string, Invitation>();
  for (const invitation of invitations) {
    if (acceptedUserIds.has(invitation.invitedUserId)) continue;
    if (!latestInvitationByUser.has(invitation.invitedUserId)) {
      latestInvitationByUser.set(invitation.invitedUserId, invitation);
    }
  }

  const directByUser = new Map<string, MemberRow["direct"]>();
  for (const m of members) directByUser.set(m.userId, { status: "accepted", role: m.role, roleId: m.roleId });
  for (const i of Array.from(latestInvitationByUser.values())) {
    if (i.status === "pending") directByUser.set(i.invitedUserId, { status: "invited", role: i.role, invitationId: i.id });
    if (i.status === "expired") directByUser.set(i.invitedUserId, { status: "expired", role: i.role, invitationId: i.id });
  }

  // Union of everyone with a direct record OR team-derived access — a
  // person with team access only (no direct record at all) used to be
  // absent from this panel entirely, same underlying bug.
  const allUserIds = new Set([...directByUser.keys(), ...teamSourcesByUser.keys()]);
  const rows: MemberRow[] = Array.from(allUserIds).map((userId) => ({
    userId,
    direct: directByUser.get(userId) ?? null,
    teams: teamSourcesByUser.get(userId) ?? [],
  }));

  const projectRolesQuery = useQuery({
    queryKey: roleKeys.list(project.orgId),
    queryFn: () => listRoles(project.orgId, "project"),
  });
  const projectRoles = projectRolesQuery.data ?? EMPTY_ROLES;

  const [inviteUser, setInviteUser] = useState<User | null>(null);
  const [inviteRole, setInviteRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Draft edits keyed by userId — synced from fetched members, only sent on
  // explicit "Save" (not autosaved on every keystroke).
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Separate draft map for the permission-role picker (NO_ROLE sentinel or
  // a role id) — independent of the free-text role above.
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(members.map((m) => [m.userId, m.role])));
    setRoleDrafts(Object.fromEntries(members.map((m) => [m.userId, m.roleId ?? NO_ROLE])));
  }, [members]);

  function invalidateMembers() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: projectMemberKeys.list(project.id) }),
      queryClient.invalidateQueries({ queryKey: invitationKeys.byProject(project.id) }),
    ]);
  }

  const inviteMutation = useMutation({
    mutationFn: () => createProjectInvitation(project.id, { userId: inviteUser!.id, role: inviteRole.trim() }),
    onSuccess: async () => {
      // .mine is the invitee's own inbox; .byProject(project.id) is what
      // actually drives this panel's list.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: invitationKeys.mine }),
        queryClient.invalidateQueries({ queryKey: invitationKeys.byProject(project.id) }),
      ]);
      toast.success(`Invited ${inviteUser!.name}`);
      setInviteUser(null);
      setInviteRole("");
      setError(null);
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, role, roleId }: { userId: string; role: string; roleId: string | null }) =>
      updateProjectMemberRole(project.id, userId, { role, roleId }),
    onSuccess: (_data, { userId }) => {
      invalidateMembers();
      const name = usersById.get(userId)?.name;
      toast.success(name ? `Updated ${name}'s role` : "Role updated");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeProjectMember(project.id, userId),
    onSuccess: (_data, userId) => {
      invalidateMembers();
      const name = usersById.get(userId)?.name;
      toast.success(name ? `Removed ${name}` : "Member removed");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) => revokeProjectInvitation(project.id, invitationId),
    onSuccess: () => {
      invalidateMembers();
      toast.success("Invitation revoked");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  return (
    <div className="space-y-3">
      {membersQuery.isLoading || invitationsQuery.isLoading || teamMembersQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No members yet — invite someone or grant a team access.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row) => {
            const user = usersById.get(row.userId);
            const isAccepted = row.direct?.status === "accepted";
            const draft = drafts[row.userId] ?? row.direct?.role ?? "";
            const roleDraft = roleDrafts[row.userId] ?? row.direct?.roleId ?? NO_ROLE;
            const dirty =
              isAccepted && (draft !== row.direct?.role || roleDraft !== (row.direct?.roleId ?? NO_ROLE));
            return (
              <li
                key={row.userId}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user?.name ?? row.userId}</p>
                  {user && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
                </div>
                {row.direct && (
                  <StatusChip status={MEMBER_STATUS_CHIP[row.direct.status].status} label={MEMBER_STATUS_CHIP[row.direct.status].label} />
                )}
                {/* Team-derived access — shown alongside, never in place of, the
                    direct status above, since a person can hold both at once
                    (e.g. a stale individual invite plus real access via a
                    team grant). See docs/architecture/access-and-inheritance.md. */}
                {row.teams.map((source) => (
                  <Badge key={source.teamId} variant="outline">
                    {source.teamName} · {source.role}
                  </Badge>
                ))}
                {isAccepted && canManageMembers ? (
                  <>
                    <Input
                      value={draft}
                      onChange={(event) => setDrafts((prev) => ({ ...prev, [row.userId]: event.target.value }))}
                      list="project-role-suggestions"
                      className="h-8 w-32"
                      maxLength={64}
                    />
                    {/* Permission role — independent of the free-text label
                        above. NO_ROLE means "no custom role assigned", not
                        "no access": access still comes from the free-text
                        role's org-level floor. See RoleService. */}
                    <Select
                      value={roleDraft}
                      onValueChange={(v) => setRoleDrafts((prev) => ({ ...prev, [row.userId]: v }))}
                    >
                      <SelectTrigger size="sm" className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_ROLE}>No permission role</SelectItem>
                        {projectRoles.map((role) => (
                          <SelectItem key={role.id} value={role.id}>
                            {role.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!dirty || !draft.trim() || updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({
                          userId: row.userId,
                          role: draft.trim(),
                          roleId: roleDraft === NO_ROLE ? null : roleDraft,
                        })
                      }
                    >
                      Save
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => removeMutation.mutate(row.userId)}
                      disabled={removeMutation.isPending}
                      aria-label={`Remove ${user?.name ?? row.userId}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </>
                ) : row.direct ? (
                  <>
                    <span className="w-36 truncate text-right text-xs text-muted-foreground">{row.direct.role}</span>
                    {row.direct.status === "invited" && row.direct.invitationId && canRevokeInvitations && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => revokeMutation.mutate(row.direct!.invitationId!)}
                        disabled={revokeMutation.isPending}
                        aria-label={`Revoke invitation for ${user?.name ?? row.userId}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canManageMembers && (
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
                excludeUserIds={[...members.map((m) => m.userId), ...pendingInvitations.map((i) => i.invitedUserId)]}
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
        </div>
      )}
      {/* Not nested in the invite form above — a remove/revoke error (only
          reachable with canManageMembers/canRevokeInvitations, which don't
          imply the invite form is shown) needs to surface even when that
          form is hidden. */}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function TeamsPanel({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const permissions = useProjectPermissions(project.id);
  const canManageTeams = permissions.has("project:teams:manage");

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

  const projectRolesQuery = useQuery({
    queryKey: roleKeys.list(project.orgId),
    queryFn: () => listRoles(project.orgId, "project"),
  });
  const projectRoles = projectRolesQuery.data ?? EMPTY_ROLES;

  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [newRole, setNewRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(grants.map((g) => [g.teamId, g.role])));
    setRoleDrafts(Object.fromEntries(grants.map((g) => [g.teamId, g.roleId ?? NO_ROLE])));
  }, [grants]);

  function invalidateGrants() {
    // Also invalidates the resolved-members view (projectTeamMemberKeys)
    // that MembersPanel reads — granting/updating/revoking a team's access
    // changes who effectively has access, not just the grant list shown
    // here.
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: projectTeamKeys.list(project.id) }),
      queryClient.invalidateQueries({ queryKey: projectTeamMemberKeys.list(project.id) }),
    ]);
  }

  const grantMutation = useMutation({
    mutationFn: () => grantProjectTeam(project.id, { teamId: selectedTeamId, role: newRole.trim() }),
    onSuccess: async () => {
      const grantedName = teamsById.get(selectedTeamId)?.name;
      await invalidateGrants();
      setSelectedTeamId("");
      setNewRole("");
      setError(null);
      toast.success(grantedName ? `Granted ${grantedName} access` : "Team access granted");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ teamId, role, roleId }: { teamId: string; role: string; roleId: string | null }) =>
      updateProjectTeamGrant(project.id, teamId, { role, roleId }),
    onSuccess: (_data, { teamId }) => {
      invalidateGrants();
      const name = teamsById.get(teamId)?.name;
      toast.success(name ? `Updated ${name}'s access` : "Access updated");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (teamId: string) => revokeProjectTeam(project.id, teamId),
    onSuccess: (_data, teamId) => {
      invalidateGrants();
      const name = teamsById.get(teamId)?.name;
      toast.success(name ? `Revoked ${name}'s access` : "Access revoked");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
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
            const roleDraft = roleDrafts[grant.teamId] ?? grant.roleId ?? NO_ROLE;
            const dirty = draft !== grant.role || roleDraft !== (grant.roleId ?? NO_ROLE);
            return (
              <li key={grant.teamId} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
                <p className="min-w-0 flex-1 truncate text-sm font-medium">{team?.name ?? grant.teamId}</p>
                {canManageTeams ? (
                  <>
                    <Input
                      value={draft}
                      onChange={(event) => setDrafts((prev) => ({ ...prev, [grant.teamId]: event.target.value }))}
                      list="project-team-role-suggestions"
                      className="h-8 w-32"
                      maxLength={64}
                    />
                    <Select
                      value={roleDraft}
                      onValueChange={(v) => setRoleDrafts((prev) => ({ ...prev, [grant.teamId]: v }))}
                    >
                      <SelectTrigger size="sm" className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_ROLE}>No permission role</SelectItem>
                        {projectRoles.map((role) => (
                          <SelectItem key={role.id} value={role.id}>
                            {role.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!dirty || !draft.trim() || updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({
                          teamId: grant.teamId,
                          role: draft.trim(),
                          roleId: roleDraft === NO_ROLE ? null : roleDraft,
                        })
                      }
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
                  </>
                ) : (
                  <span className="w-36 truncate text-right text-xs text-muted-foreground">{grant.role}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canManageTeams && (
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
      )}
    </div>
  );
}
