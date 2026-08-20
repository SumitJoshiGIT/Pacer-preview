"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Pencil, Trash2, Users } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { useOrgsPicker } from "@/lib/use-orgs-picker";
import { useProject } from "@/lib/use-project";
import { useProjectPermissions } from "@/lib/use-project-permissions";
import { listProjectMembers, projectMemberKeys } from "@/lib/project-members-api";
import { leaveProject, projectKeys, updateProject, deleteProject, type UpdateProjectInput } from "@/lib/projects-api";
import { ProjectFormDialog } from "./project-form-dialog";
import { DeleteProjectAlertDialog } from "./delete-project-alert-dialog";
import { LeaveProjectAlertDialog } from "./leave-project-alert-dialog";
import { ProjectTeamDialog } from "./project-team-dialog";
import { ProjectSlackSection } from "./project-slack-section";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

// Self-contained (own queries/dialogs/mutations), matching every other
// project route's convention — see ProjectGithubSection, etc. Moved
// verbatim out of the old single-page ProjectDetailSection's "Settings"
// tab, now that tabs are real routes rather than shared client state.
export function ProjectSettingsSection({ projectId }: { projectId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const orgsPicker = useOrgsPicker();
  const orgs = orgsPicker.data?.items ?? [];
  const permissions = useProjectPermissions(projectId);
  const { data: session } = authClient.useSession();
  const projectQuery = useProject(projectId);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // Same query key ProjectTeamDialog's Members panel uses, so opening that
  // dialog doesn't re-fetch — only to answer "is the current user a direct
  // member at all" for the Leave project button (team-granted-only access
  // has nothing here to leave, see ProjectService.leave).
  const membersQuery = useQuery({
    queryKey: projectMemberKeys.list(projectId),
    queryFn: () => listProjectMembers(projectId),
  });
  const isDirectMember = Boolean(session && membersQuery.data?.some((m) => m.userId === session.user.id));

  const updateMutation = useMutation({
    mutationFn: (input: UpdateProjectInput) => updateProject(projectId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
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
    mutationFn: () => deleteProject(projectId),
    onSuccess: async () => {
      const deletedName = projectQuery.data?.name;
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      toast.success(deletedName ? `Deleted "${deletedName}"` : "Project deleted");
      router.push("/dashboard/projects");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setDeleteError(message);
      toast.error(message);
    },
  });

  const leaveMutation = useMutation({
    mutationFn: () => leaveProject(projectId),
    onSuccess: async () => {
      const leftName = projectQuery.data?.name;
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      toast.success(leftName ? `Left "${leftName}"` : "Left the project");
      router.push("/dashboard/projects");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setLeaveError(message);
      toast.error(message);
    },
  });

  if (projectQuery.isLoading || permissions.isLoading) {
    return <div className="h-8 w-72 animate-pulse rounded bg-muted" />;
  }

  if (!projectQuery.data) {
    return <p className="text-sm text-destructive">Project not found.</p>;
  }
  const project = projectQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {permissions.has("project:manage") && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFormError(null);
              setEditOpen(true);
            }}
          >
            <Pencil className="size-4" />
            Edit project
          </Button>
        )}
        {(permissions.has("project:members:read") || permissions.has("project:teams:read")) && (
          <Button variant="outline" size="sm" onClick={() => setTeamOpen(true)}>
            <Users className="size-4" />
            Manage team
          </Button>
        )}
        {permissions.has("project:manage") && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 className="size-4" />
            Delete project
          </Button>
        )}
        {isDirectMember && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLeaveError(null);
              setLeaveOpen(true);
            }}
          >
            <LogOut className="size-4" />
            Leave project
          </Button>
        )}
      </div>

      <ProjectSlackSection projectId={projectId} />

      <ProjectFormDialog
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open);
          if (!open) setFormError(null);
        }}
        project={project}
        orgs={orgs}
        onSubmit={(input) => updateMutation.mutate(input)}
        isSubmitting={updateMutation.isPending}
        error={formError}
      />

      <DeleteProjectAlertDialog
        project={deleteOpen ? project : null}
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

      <ProjectTeamDialog project={teamOpen ? project : null} onOpenChange={setTeamOpen} />

      <LeaveProjectAlertDialog
        project={leaveOpen ? project : null}
        onOpenChange={(open) => {
          if (!open) {
            setLeaveOpen(false);
            setLeaveError(null);
          }
        }}
        onConfirm={() => leaveMutation.mutate()}
        isLeaving={leaveMutation.isPending}
        error={leaveError}
      />
    </div>
  );
}
