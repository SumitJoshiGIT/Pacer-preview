"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useOrgsPicker } from "@/lib/use-orgs-picker";
import {
  createProject,
  deleteProject,
  listProjects,
  projectKeys,
  updateProject,
  type CreateProjectInput,
  type Project,
  type UpdateProjectInput,
} from "@/lib/projects-api";
import { ProjectsTable } from "./projects-table";
import { ProjectFormDialog } from "./project-form-dialog";
import { DeleteProjectAlertDialog } from "./delete-project-alert-dialog";
import { ProjectTeamDialog } from "./project-team-dialog";

const PAGE_LIMIT = 20;
const ALL_ORGS = "all";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function ProjectsSection() {
  const queryClient = useQueryClient();
  const orgsPicker = useOrgsPicker();
  const orgs = orgsPicker.data?.items ?? [];
  const orgsById = useMemo(() => new Map(orgs.map((org) => [org.id, org])), [orgs]);

  const [page, setPage] = useState(1);
  const [orgFilter, setOrgFilter] = useState<string>(ALL_ORGS);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [teamProject, setTeamProject] = useState<Project | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const listParams = {
    page,
    limit: PAGE_LIMIT,
    orgId: orgFilter === ALL_ORGS ? undefined : orgFilter,
    search: debouncedSearch.trim() || undefined,
  };
  const query = useQuery({
    queryKey: projectKeys.list(listParams),
    queryFn: () => listProjects(listParams),
  });

  function invalidateProjects() {
    return queryClient.invalidateQueries({ queryKey: projectKeys.all });
  }

  // Keyed on the debounced value (not raw `search`) so this doesn't fire on
  // every keystroke — only once the term that will actually be queried
  // settles, same cadence as the query itself.
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const createMutation = useMutation({
    mutationFn: (input: CreateProjectInput) => createProject(input),
    onSuccess: async (project) => {
      await invalidateProjects();
      setCreateOpen(false);
      setFormError(null);
      toast.success(`Created "${project.name}"`);
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setFormError(message);
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ projectId, input }: { projectId: string; input: UpdateProjectInput }) =>
      updateProject(projectId, input),
    onSuccess: async () => {
      await invalidateProjects();
      setEditingProject(null);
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
    mutationFn: (projectId: string) => deleteProject(projectId),
    onSuccess: async () => {
      const deletedName = deletingProject?.name;
      await invalidateProjects();
      setDeletingProject(null);
      setDeleteError(null);
      toast.success(deletedName ? `Deleted "${deletedName}"` : "Project deleted");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setDeleteError(message);
      toast.error(message);
    },
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasNextPage = page * PAGE_LIMIT < total;
  const canCreate = orgs.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Select
            value={orgFilter}
            onValueChange={(value) => {
              setOrgFilter(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-56">
              <SelectValue placeholder="All organizations" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_ORGS}>All organizations</SelectItem>
              {orgs.map((org) => (
                <SelectItem key={org.id} value={org.id}>
                  {org.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <SearchInput value={search} onChange={setSearch} placeholder="Search projects..." className="w-56" />
        </div>

        <Button
          size="sm"
          disabled={!canCreate}
          title={canCreate ? undefined : "Create an organization first"}
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="size-4" />
          New project
        </Button>
      </div>

      <ProjectsTable
        projects={items}
        orgsById={orgsById}
        isLoading={query.isLoading}
        isError={query.isError}
        errorMessage={query.error ? toErrorMessage(query.error) : null}
        onRetry={() => query.refetch()}
        onCreate={() => {
          setFormError(null);
          setCreateOpen(true);
        }}
        canCreate={canCreate}
        onEdit={(project) => {
          setFormError(null);
          setEditingProject(project);
        }}
        onDelete={(project) => {
          setDeleteError(null);
          setDeletingProject(project);
        }}
        onManageTeam={(project) => setTeamProject(project)}
      />

      {total > PAGE_LIMIT && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs text-muted-foreground">
            Page {page} of {Math.max(1, Math.ceil(total / PAGE_LIMIT))}
          </span>
          <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button variant="outline" size="sm" disabled={!hasNextPage} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}

      <ProjectFormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setFormError(null);
        }}
        orgs={orgs}
        onSubmit={(input) => createMutation.mutate(input as CreateProjectInput)}
        isSubmitting={createMutation.isPending}
        error={formError}
      />

      <ProjectFormDialog
        open={editingProject !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingProject(null);
            setFormError(null);
          }
        }}
        project={editingProject ?? undefined}
        orgs={orgs}
        onSubmit={(input) => {
          if (editingProject) {
            updateMutation.mutate({ projectId: editingProject.id, input });
          }
        }}
        isSubmitting={updateMutation.isPending}
        error={formError}
      />

      <DeleteProjectAlertDialog
        project={deletingProject}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingProject(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => {
          if (deletingProject) deleteMutation.mutate(deletingProject.id);
        }}
        isDeleting={deleteMutation.isPending}
        error={deleteError}
      />

      <ProjectTeamDialog project={teamProject} onOpenChange={(open) => !open && setTeamProject(null)} />
    </div>
  );
}
