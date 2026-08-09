"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Trash2, Users } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { StatusChip, type Status } from "@/components/status-chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api-client";
import { useOrgsPicker } from "@/lib/use-orgs-picker";
import {
  getProject,
  projectKeys,
  updateProject,
  deleteProject,
  type ProjectStatus,
  type UpdateProjectInput,
} from "@/lib/projects-api";
import { ProjectFormDialog } from "./project-form-dialog";
import { DeleteProjectAlertDialog } from "./delete-project-alert-dialog";
import { ProjectGithubSection } from "./project-github-section";
import { ProjectTeamDialog } from "./project-team-dialog";
import { ProjectAnalyticsSection } from "./project-analytics-section";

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

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => getProject(projectId),
  });

  const updateMutation = useMutation({
    mutationFn: (input: UpdateProjectInput) => updateProject(projectId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      setEditOpen(false);
      setFormError(null);
    },
    onError: (err) => setFormError(toErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteProject(projectId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      router.push("/dashboard/projects");
    },
    onError: (err) => setDeleteError(toErrorMessage(err)),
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

      <Tabs defaultValue="dashboard">
        <TabsList>
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="mt-4">
          <ProjectGithubSection project={project} />
        </TabsContent>

        <TabsContent value="analytics" className="mt-4">
          <ProjectAnalyticsSection project={project} />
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
              Edit project
            </Button>
            <Button variant="outline" size="sm" onClick={() => setTeamOpen(true)}>
              <Users className="size-4" />
              Manage team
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
              Delete project
            </Button>
          </div>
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
    </div>
  );
}
