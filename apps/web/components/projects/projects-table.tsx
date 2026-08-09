"use client";

import { useRouter } from "next/navigation";
import { Pencil, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusChip, type Status } from "@/components/status-chip";
import type { Org } from "@/lib/orgs-api";
import type { Project, ProjectStatus } from "@/lib/projects-api";

const PROJECT_STATUS_CHIP: Record<ProjectStatus, { status: Status; label: string }> = {
  draft: { status: "warning", label: "Draft" },
  active: { status: "success", label: "Active" },
  archived: { status: "neutral", label: "Archived" },
};

interface ProjectsTableProps {
  projects: Project[];
  orgsById: Map<string, Org>;
  isLoading: boolean;
  isError: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onCreate: () => void;
  canCreate: boolean;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onManageTeam: (project: Project) => void;
}

function formatDate(value?: string): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function ProjectsTable({
  projects,
  orgsById,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onCreate,
  canCreate,
  onEdit,
  onDelete,
  onManageTeam,
}: ProjectsTableProps) {
  const router = useRouter();

  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border py-12 text-center">
        <p className="text-sm text-destructive">{errorMessage ?? "Could not load projects."}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-2 rounded-lg border border-border p-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 w-full animate-pulse rounded bg-muted" />
        ))}
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border py-12 text-center">
        <p className="text-sm text-muted-foreground">No projects yet.</p>
        <Button size="sm" onClick={onCreate} disabled={!canCreate}>
          Create project
        </Button>
        {!canCreate && (
          <p className="text-xs text-muted-foreground">Create an organization first.</p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Organization</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="w-32 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {projects.map((project) => {
            const chip = PROJECT_STATUS_CHIP[project.status];
            return (
              <TableRow
                key={project.id}
                className="cursor-pointer"
                onClick={() => router.push(`/dashboard/projects/${project.id}`)}
              >
                <TableCell className="font-medium">{project.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {orgsById.get(project.orgId)?.name ?? project.orgId}
                </TableCell>
                <TableCell>
                  <StatusChip status={chip.status} label={chip.label} />
                </TableCell>
                <TableCell className="text-muted-foreground">{formatDate(project.createdAt)}</TableCell>
                <TableCell className="text-right" onClick={(event) => event.stopPropagation()}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onManageTeam(project)}
                    aria-label={`Manage team for ${project.name}`}
                  >
                    <Users className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onEdit(project)}
                    aria-label={`Edit ${project.name}`}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onDelete(project)}
                    aria-label={`Delete ${project.name}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
