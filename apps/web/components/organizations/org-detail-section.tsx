"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { StatusChip, type Status } from "@/components/status-chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import {
  deleteOrg,
  getOrg,
  orgKeys,
  updateOrg,
  type UpdateOrgInput,
} from "@/lib/orgs-api";
import {
  listOrgMembers,
  orgMemberKeys,
  removeOrgMember,
  updateOrgMemberRole,
  type OrgMember,
  type OrgRole,
} from "@/lib/org-members-api";
import {
  createTeam,
  deleteTeam,
  listTeams,
  teamKeys,
  updateTeam,
  type CreateTeamInput,
  type Team,
  type UpdateTeamInput,
} from "@/lib/teams-api";
import { listProjects, projectKeys, type CreateProjectInput, type ProjectStatus, createProject } from "@/lib/projects-api";
import { OrganizationFormDialog } from "./organization-form-dialog";
import { DeleteOrgAlertDialog } from "./delete-org-alert-dialog";
import { OrgInviteDialog } from "./org-invite-dialog";
import { TeamFormDialog } from "./team-form-dialog";
import { DeleteTeamAlertDialog } from "./delete-team-alert-dialog";
import { TeamMembersDialog } from "./team-members-dialog";

const ORG_ROLES: OrgRole[] = ["admin", "lead", "developer"];
const EMPTY_MEMBERS: OrgMember[] = [];
const EMPTY_TEAMS: Team[] = [];

const PROJECT_STATUS_CHIP: Record<ProjectStatus, { status: Status; label: string }> = {
  draft: { status: "warning", label: "Draft" },
  active: { status: "success", label: "Active" },
  archived: { status: "neutral", label: "Archived" },
};

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function OrgDetailSection({ orgId }: { orgId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const orgQuery = useQuery({ queryKey: orgKeys.detail(orgId), queryFn: () => getOrg(orgId) });

  if (orgQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-4 w-32 animate-pulse rounded bg-muted" />
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  if (orgQuery.isError || !orgQuery.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <p className="text-sm text-destructive">
          {orgQuery.error ? toErrorMessage(orgQuery.error) : "Organization not found."}
        </p>
      </div>
    );
  }

  const org = orgQuery.data;

  return (
    <OrgDetailBody
      org={org}
      onDeleted={() => {
        void queryClient.invalidateQueries({ queryKey: orgKeys.all });
        router.push("/dashboard/organizations");
      }}
    />
  );
}

function BackLink() {
  return (
    <Link href="/dashboard/organizations" className="text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="mr-1 inline size-3.5" />
      Back to organizations
    </Link>
  );
}

function OrgDetailBody({ org, onDeleted }: { org: { id: string; name: string; slug: string }; onDeleted: () => void }) {
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: (input: UpdateOrgInput) => updateOrg(org.id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: orgKeys.all });
      setEditOpen(false);
      setFormError(null);
    },
    onError: (err) => setFormError(toErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteOrg(org.id),
    onSuccess: () => onDeleted(),
    onError: (err) => setDeleteError(toErrorMessage(err)),
  });

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <BackLink />
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">{org.name}</h1>
            <p className="font-mono text-xs text-muted-foreground">{org.slug}</p>
          </div>
        </div>
      </div>

      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="projects">Projects</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="members" className="mt-4">
          <MembersTab orgId={org.id} orgName={org.name} />
        </TabsContent>

        <TabsContent value="teams" className="mt-4">
          <TeamsTab orgId={org.id} />
        </TabsContent>

        <TabsContent value="projects" className="mt-4">
          <ProjectsTab orgId={org.id} orgName={org.name} />
        </TabsContent>

        <TabsContent value="settings" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFormError(null);
                setEditOpen(true);
              }}
            >
              <Pencil className="size-4" />
              Edit organization
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="size-4" />
              Delete organization
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <OrganizationFormDialog
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open);
          if (!open) setFormError(null);
        }}
        org={org}
        onSubmit={(input) => updateMutation.mutate(input as UpdateOrgInput)}
        isSubmitting={updateMutation.isPending}
        error={formError}
      />

      <DeleteOrgAlertDialog
        org={deleteOpen ? org : null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
        onConfirm={() => deleteMutation.mutate()}
        isDeleting={deleteMutation.isPending}
        error={deleteError}
      />
    </div>
  );
}

function MembersTab({ orgId, orgName }: { orgId: string; orgName: string }) {
  const queryClient = useQueryClient();
  const usersPicker = useUsersPicker();
  const users = usersPicker.data?.items ?? [];
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, OrgRole>>({});

  const membersQuery = useQuery({ queryKey: orgMemberKeys.list(orgId), queryFn: () => listOrgMembers(orgId) });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  useEffect(() => {
    setDrafts(Object.fromEntries(members.map((m) => [m.userId, m.role])));
  }, [members]);

  function invalidate() {
    return queryClient.invalidateQueries({ queryKey: orgMemberKeys.list(orgId) });
  }

  const updateMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: OrgRole }) => updateOrgMemberRole(orgId, userId, { role }),
    onSuccess: () => invalidate(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeOrgMember(orgId, userId),
    onSuccess: () => invalidate(),
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {members.length > 0 ? `${members.length} member${members.length === 1 ? "" : "s"}` : ""}
        </p>
        <Button size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus className="size-4" />
          Invite
        </Button>
      </div>

      {membersQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : members.length === 0 ? (
        <p className="rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">
          No members yet — invite someone to get started.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {members.map((member) => {
            const user = usersById.get(member.userId);
            const draft = drafts[member.userId] ?? member.role;
            const dirty = draft !== member.role;
            return (
              <li key={member.userId} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{user?.name ?? member.userId}</p>
                  {user && (
                    <p className="truncate text-xs text-muted-foreground">
                      {user.email} · @{user.handle}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Select value={draft} onValueChange={(v) => setDrafts((prev) => ({ ...prev, [member.userId]: v as OrgRole }))}>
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

      {error && <p className="text-sm text-destructive">{error}</p>}

      <OrgInviteDialog
        orgId={orgId}
        orgName={orgName}
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        existingMemberIds={members.map((m) => m.userId)}
      />
    </div>
  );
}

function TeamsTab({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<Team | null>(null);
  const [managingTeam, setManagingTeam] = useState<Team | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const teamsQuery = useQuery({ queryKey: teamKeys.list(orgId), queryFn: () => listTeams(orgId) });
  const teams = teamsQuery.data ?? EMPTY_TEAMS;

  function invalidate() {
    return queryClient.invalidateQueries({ queryKey: teamKeys.list(orgId) });
  }

  const createMutation = useMutation({
    mutationFn: (input: CreateTeamInput) => createTeam(orgId, input),
    onSuccess: async () => {
      await invalidate();
      setCreateOpen(false);
      setFormError(null);
    },
    onError: (err) => setFormError(toErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ teamId, input }: { teamId: string; input: UpdateTeamInput }) => updateTeam(teamId, input),
    onSuccess: async () => {
      await invalidate();
      setEditingTeam(null);
      setFormError(null);
    },
    onError: (err) => setFormError(toErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (teamId: string) => deleteTeam(teamId),
    onSuccess: async () => {
      await invalidate();
      setDeletingTeam(null);
      setDeleteError(null);
    },
    onError: (err) => setDeleteError(toErrorMessage(err)),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{teams.length > 0 ? `${teams.length} team${teams.length === 1 ? "" : "s"}` : ""}</p>
        <Button
          size="sm"
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="size-4" />
          New team
        </Button>
      </div>

      {teamsQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : teams.length === 0 ? (
        <p className="rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">
          No teams yet — group members to grant them project access in bulk.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {teams.map((team) => (
            <li key={team.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{team.name}</p>
                {team.description && <p className="truncate text-xs text-muted-foreground">{team.description}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="ghost" size="icon-sm" onClick={() => setManagingTeam(team)} aria-label={`Manage members of ${team.name}`}>
                  <Users className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => {
                    setFormError(null);
                    setEditingTeam(team);
                  }}
                  aria-label={`Edit ${team.name}`}
                >
                  <Pencil className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => {
                    setDeleteError(null);
                    setDeletingTeam(team);
                  }}
                  aria-label={`Delete ${team.name}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <TeamFormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setFormError(null);
        }}
        onSubmit={(input) => createMutation.mutate(input as CreateTeamInput)}
        isSubmitting={createMutation.isPending}
        error={formError}
      />

      <TeamFormDialog
        open={editingTeam !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingTeam(null);
            setFormError(null);
          }
        }}
        team={editingTeam ?? undefined}
        onSubmit={(input) => {
          if (editingTeam) updateMutation.mutate({ teamId: editingTeam.id, input });
        }}
        isSubmitting={updateMutation.isPending}
        error={formError}
      />

      <DeleteTeamAlertDialog
        team={deletingTeam}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingTeam(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => {
          if (deletingTeam) deleteMutation.mutate(deletingTeam.id);
        }}
        isDeleting={deleteMutation.isPending}
        error={deleteError}
      />

      <TeamMembersDialog team={managingTeam} onOpenChange={(open) => !open && setManagingTeam(null)} />
    </div>
  );
}

function ProjectsTab({ orgId, orgName }: { orgId: string; orgName: string }) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: projectKeys.list({ orgId, limit: 100 }),
    queryFn: () => listProjects({ orgId, limit: 100 }),
  });
  const projects = projectsQuery.data?.items ?? [];

  const createMutation = useMutation({
    mutationFn: (input: CreateProjectInput) => createProject(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      setCreating(false);
      setName("");
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{projects.length > 0 ? `${projects.length} project${projects.length === 1 ? "" : "s"}` : ""}</p>
        {creating ? (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Project name"
              className="h-8 rounded-md border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button
              size="sm"
              disabled={!name.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate({ orgId, name: name.trim() })}
            >
              {createMutation.isPending ? "Creating..." : "Create"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New project
          </Button>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {projectsQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <p className="rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">
          No projects in {orgName || "this organization"} yet.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {projects.map((project) => {
            const chip = PROJECT_STATUS_CHIP[project.status];
            return (
              <li key={project.id}>
                <Link
                  href={`/dashboard/projects/${project.id}`}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2 hover:bg-accent"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{project.name}</p>
                    {project.description && <p className="truncate text-xs text-muted-foreground">{project.description}</p>}
                  </div>
                  <StatusChip status={chip.status} label={chip.label} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
