"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogOut, Pencil, Trash2, Users } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusChip, type Status } from "@/components/status-chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { useOrgsPicker } from "@/lib/use-orgs-picker";
import { useProjectPermissions } from "@/lib/use-project-permissions";
import { listProjectMembers, projectMemberKeys } from "@/lib/project-members-api";
import {
  getProject,
  leaveProject,
  projectKeys,
  updateProject,
  deleteProject,
  type ProjectStatus,
  type UpdateProjectInput,
} from "@/lib/projects-api";
import { ProjectFormDialog } from "./project-form-dialog";
import { DeleteProjectAlertDialog } from "./delete-project-alert-dialog";
import { LeaveProjectAlertDialog } from "./leave-project-alert-dialog";
import { ProjectGithubSection } from "./project-github-section";
import { ProjectTeamDialog } from "./project-team-dialog";
import { ProjectAnalyticsSection } from "./project-analytics-section";
import { ProjectCodeGraphSection } from "./project-code-graph-section";
import { ProjectOwnershipSection } from "./project-ownership-section";
import { ProjectImpactSection } from "./project-impact-section";
import { ProjectGraphCanvasSection } from "./project-graph-canvas-section";

const PROJECT_STATUS_CHIP: Record<ProjectStatus, { status: Status; label: string }> = {
  draft: { status: "warning", label: "Draft" },
  active: { status: "success", label: "Active" },
  archived: { status: "neutral", label: "Archived" },
};

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function ProjectDetailSection({ projectId }: { projectId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const orgsPicker = useOrgsPicker();
  const orgs = orgsPicker.data?.items ?? [];
  const permissions = useProjectPermissions(projectId);
  const { data: session } = authClient.useSession();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  // Shared with the Graph canvas tab, so clicking a file node there can jump
  // straight to its commit history/discussion view in the Code Graph tab.
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);

  function jumpToFile(path: string) {
    setSelectedFilePath(path);
    setActiveTab("code-graph");
  }

  const query = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => getProject(projectId),
  });

  // Only to answer "is the current user a direct member at all" for the
  // Leave project button below — team-granted-only access has nothing here
  // to leave (see ProjectService.leave). Same query key ProjectTeamDialog's
  // Members panel uses, so opening that dialog doesn't re-fetch.
  const membersQuery = useQuery({
    queryKey: projectMemberKeys.list(projectId),
    queryFn: () => listProjectMembers(projectId),
  });
  const isDirectMember = Boolean(
    session && membersQuery.data?.some((m) => m.userId === session.user.id),
  );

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
      const deletedName = query.data?.name;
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
      const leftName = query.data?.name;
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

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-4 w-32 animate-pulse rounded bg-muted" />
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="space-y-4">
        <Link href="/dashboard/projects" className="text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="mr-1 inline size-3.5" />
          Back to projects
        </Link>
        <p className="text-sm text-destructive">{query.error ? toErrorMessage(query.error) : "Project not found."}</p>
      </div>
    );
  }

  const project = query.data;
  const org = orgs.find((o) => o.id === project.orgId);
  const chip = PROJECT_STATUS_CHIP[project.status];

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link href="/dashboard/projects" className="text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="mr-1 inline size-3.5" />
          Back to projects
        </Link>

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
              <StatusChip status={chip.status} label={chip.label} />
            </div>
            <p className="text-sm text-muted-foreground">{org?.name ?? project.orgId}</p>
            {project.description && <p className="max-w-2xl text-sm text-muted-foreground">{project.description}</p>}
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="code-graph">Code Graph</TabsTrigger>
          <TabsTrigger value="graph-canvas">Graph</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="mt-4">
          <ProjectGithubSection project={project} />
        </TabsContent>

        <TabsContent value="code-graph" className="mt-4">
          <ProjectCodeGraphSection project={project} selectedPath={selectedFilePath} onSelectFile={setSelectedFilePath} />
        </TabsContent>

        <TabsContent value="graph-canvas" className="mt-4">
          <ProjectGraphCanvasSection project={project} onSelectFile={jumpToFile} />
        </TabsContent>

        <TabsContent value="insights" className="mt-4 space-y-4">
          <ProjectOwnershipSection project={project} />
          <ProjectImpactSection project={project} />
        </TabsContent>

        <TabsContent value="analytics" className="mt-4">
          <ProjectAnalyticsSection project={project} />
        </TabsContent>

        <TabsContent value="settings" className="mt-4 space-y-4">
          {permissions.isLoading ? (
            <div className="h-8 w-72 animate-pulse rounded bg-muted" />
          ) : (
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
          )}
        </TabsContent>
      </Tabs>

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
