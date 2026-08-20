"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusChip, type Status } from "@/components/status-chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useUsersPicker } from "@/lib/use-users-picker";
import { listOrgInvitations, revokeOrgInvitation, invitationKeys, type Invitation } from "@/lib/invitations-api";
import { listRoles, roleKeys, type Role } from "@/lib/roles-api";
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
import { listProjects, projectKeys, type CreateProjectInput, type ProjectStatus, createProject } from "@/lib/projects-api";
import { OrganizationFormDialog } from "./organization-form-dialog";
import { DeleteOrgAlertDialog } from "./delete-org-alert-dialog";
import { OrgInviteDialog } from "./org-invite-dialog";
import { OrgLlmConfigSection } from "./org-llm-config-section";
import { RolesTab } from "./roles-tab";
import { TeamsTab } from "./teams-tab";

const ORG_ROLES: OrgRole[] = ["admin", "lead", "developer"];
const EMPTY_MEMBERS: OrgMember[] = [];
const EMPTY_INVITATIONS: Invitation[] = [];
const EMPTY_ROLES: Role[] = [];

type MemberStatus = "accepted" | "invited" | "expired";

const MEMBER_STATUS_CHIP: Record<MemberStatus, { status: Status; label: string }> = {
  accepted: { status: "success", label: "Accepted" },
  invited: { status: "warning", label: "Invited" },
  expired: { status: "neutral", label: "Expired" },
};

// One row per person shown in the Members tab, regardless of which table
// they actually come from (org_members for "accepted", invitations for
// "invited"/"expired") — accept() moves a person from the latter to the
// former, so the same person is never both at once.
interface MemberRow {
  userId: string;
  role: string;
  roleId?: string;
  status: MemberStatus;
  invitationId?: string;
}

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
      toast.success("Saved");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setFormError(message);
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteOrg(org.id),
    onSuccess: () => {
      toast.success(`Deleted "${org.name}"`);
      onDeleted();
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setDeleteError(message);
      toast.error(message);
    },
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
          <TabsTrigger value="roles">Roles</TabsTrigger>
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

        <TabsContent value="roles" className="mt-4">
          <RolesTab orgId={org.id} />
        </TabsContent>

        <TabsContent value="settings" className="mt-4 space-y-6">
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

          <OrgLlmConfigSection orgId={org.id} />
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
  // Keyed by userId. Value is either a built-in OrgRole enum string
  // ("admin"/"lead"/"developer") or a custom role's id — see the Select
  // below, whose options mix both. Whichever kind it is determines what
  // updateMutation sends (see handleSave).
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const membersQuery = useQuery({ queryKey: orgMemberKeys.list(orgId), queryFn: () => listOrgMembers(orgId) });
  const members = membersQuery.data ?? EMPTY_MEMBERS;

  const customRolesQuery = useQuery({ queryKey: roleKeys.list(orgId), queryFn: () => listRoles(orgId, "org") });
  const customRoles = (customRolesQuery.data ?? EMPTY_ROLES).filter((r) => !r.isSystem);

  const invitationsQuery = useQuery({
    queryKey: invitationKeys.byOrg(orgId),
    queryFn: () => listOrgInvitations(orgId),
  });
  const invitations = invitationsQuery.data ?? EMPTY_INVITATIONS;
  const pendingInvitations = invitations.filter((i) => i.status === "pending");
  const acceptedUserIds = new Set(members.map((m) => m.userId));

  // One row per person, not one row per invitation ever sent: someone can
  // accumulate several expired invitations across re-invite cycles (see
  // InvitationService.expireStalePending), but the Members tab should show
  // their current status, not their whole history. findByOrg already orders
  // newest-first, so the first invitation seen per user here is their most
  // recent — accepted members (from org_members, always authoritative) take
  // priority over any of their own stale invitation rows.
  const latestInvitationByUser = new Map<string, Invitation>();
  for (const invitation of invitations) {
    if (acceptedUserIds.has(invitation.invitedUserId)) continue;
    if (!latestInvitationByUser.has(invitation.invitedUserId)) {
      latestInvitationByUser.set(invitation.invitedUserId, invitation);
    }
  }

  const rows: MemberRow[] = [
    ...members.map((m): MemberRow => ({ userId: m.userId, role: m.role, roleId: m.roleId, status: "accepted" })),
    ...Array.from(latestInvitationByUser.values()).flatMap((i): MemberRow[] => {
      if (i.status === "pending") return [{ userId: i.invitedUserId, role: i.role, status: "invited", invitationId: i.id }];
      if (i.status === "expired") return [{ userId: i.invitedUserId, role: i.role, status: "expired", invitationId: i.id }];
      return [];
    }),
  ];

  useEffect(() => {
    // A member's current selection is their custom role if one's assigned,
    // else their built-in enum role — matches RoleService.getEffectivePermissions'
    // own precedence (role_id wins when present).
    setDrafts(Object.fromEntries(members.map((m) => [m.userId, m.roleId ?? m.role])));
  }, [members]);

  function invalidate() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: orgMemberKeys.list(orgId) }),
      queryClient.invalidateQueries({ queryKey: invitationKeys.byOrg(orgId) }),
    ]);
  }

  const updateMutation = useMutation({
    mutationFn: ({ userId, role, roleId }: { userId: string; role: OrgRole; roleId: string | null }) =>
      updateOrgMemberRole(orgId, userId, { role, roleId }),
    onSuccess: (_data, { userId }) => {
      invalidate();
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
    mutationFn: (userId: string) => removeOrgMember(orgId, userId),
    onSuccess: (_data, userId) => {
      invalidate();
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
    mutationFn: (invitationId: string) => revokeOrgInvitation(orgId, invitationId),
    onSuccess: () => {
      invalidate();
      toast.success("Invitation revoked");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {rows.length > 0 ? `${rows.length} ${rows.length === 1 ? "person" : "people"}` : ""}
        </p>
        <Button size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus className="size-4" />
          Invite
        </Button>
      </div>

      {membersQuery.isLoading || invitationsQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">
          No members yet — invite someone to get started.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row) => {
            const user = usersById.get(row.userId);
            const chip = MEMBER_STATUS_CHIP[row.status];
            const isAccepted = row.status === "accepted";
            const currentValue = row.roleId ?? row.role;
            const draft = drafts[row.userId] ?? currentValue;
            const dirty = isAccepted && draft !== currentValue;
            const draftIsBuiltIn = (ORG_ROLES as string[]).includes(draft);
            return (
              <li
                key={`${row.status}-${row.userId}`}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{user?.name ?? row.userId}</p>
                  {user && (
                    <p className="truncate text-xs text-muted-foreground">
                      {user.email} · @{user.handle}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusChip status={chip.status} label={chip.label} />
                  {isAccepted ? (
                    <>
                      <Select
                        value={draft}
                        onValueChange={(v) => setDrafts((prev) => ({ ...prev, [row.userId]: v }))}
                      >
                        <SelectTrigger size="sm" className="w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ORG_ROLES.map((role) => (
                            <SelectItem key={role} value={role} className="capitalize">
                              {role}
                            </SelectItem>
                          ))}
                          {customRoles.map((role) => (
                            <SelectItem key={role.id} value={role.id}>
                              {role.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!dirty || updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({
                            userId: row.userId,
                            // Switching to a built-in role clears any earlier
                            // custom-role assignment (roleId: null) instead of
                            // leaving it stale; picking a custom role keeps
                            // whatever legacy enum value the member already
                            // had — role_id's permissions union on top of
                            // that enum role's, they don't replace it, see
                            // RoleService.getEffectivePermissions.
                            role: draftIsBuiltIn ? (draft as OrgRole) : (row.role as OrgRole),
                            roleId: draftIsBuiltIn ? null : draft,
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
                  ) : (
                    <>
                      <span className="w-28 truncate text-right text-xs text-muted-foreground capitalize">{row.role}</span>
                      {row.status === "invited" && row.invitationId && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => revokeMutation.mutate(row.invitationId!)}
                          disabled={revokeMutation.isPending}
                          aria-label={`Revoke invitation for ${user?.name ?? row.userId}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </>
                  )}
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
        existingMemberIds={[...members.map((m) => m.userId), ...pendingInvitations.map((i) => i.invitedUserId)]}
      />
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
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      setCreating(false);
      setName("");
      setError(null);
      toast.success(`Created "${project.name}"`);
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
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
