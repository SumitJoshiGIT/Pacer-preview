"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import {
  createOrg,
  deleteOrg,
  listOrgs,
  orgKeys,
  updateOrg,
  type CreateOrgInput,
  type Org,
  type UpdateOrgInput,
} from "@/lib/orgs-api";
import { OrganizationsTable } from "./organizations-table";
import { OrganizationFormDialog } from "./organization-form-dialog";
import { DeleteOrgAlertDialog } from "./delete-org-alert-dialog";
import { OrgMembersDialog } from "./org-members-dialog";

const PAGE_LIMIT = 20;

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function OrganizationsSection() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Org | null>(null);
  const [deletingOrg, setDeletingOrg] = useState<Org | null>(null);
  const [membersOrg, setMembersOrg] = useState<Org | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const listParams = { page, limit: PAGE_LIMIT };
  const query = useQuery({
    queryKey: orgKeys.list(listParams),
    queryFn: () => listOrgs(listParams),
  });

  function invalidateOrgs() {
    return queryClient.invalidateQueries({ queryKey: orgKeys.all });
  }

  const createMutation = useMutation({
    mutationFn: (input: CreateOrgInput) => createOrg(input),
    onSuccess: async () => {
      await invalidateOrgs();
      setCreateOpen(false);
      setFormError(null);
    },
    onError: (err) => setFormError(toErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ orgId, input }: { orgId: string; input: UpdateOrgInput }) => updateOrg(orgId, input),
    onSuccess: async () => {
      await invalidateOrgs();
      setEditingOrg(null);
      setFormError(null);
    },
    onError: (err) => setFormError(toErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (orgId: string) => deleteOrg(orgId),
    onSuccess: async () => {
      await invalidateOrgs();
      setDeletingOrg(null);
      setDeleteError(null);
    },
    onError: (err) => setDeleteError(toErrorMessage(err)),
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasNextPage = page * PAGE_LIMIT < total;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {total > 0 ? `${total} organization${total === 1 ? "" : "s"}` : ""}
        </p>
        <Button
          size="sm"
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="size-4" />
          New organization
        </Button>
      </div>

      <OrganizationsTable
        orgs={items}
        isLoading={query.isLoading}
        isError={query.isError}
        errorMessage={query.error ? toErrorMessage(query.error) : null}
        onRetry={() => query.refetch()}
        onCreate={() => {
          setFormError(null);
          setCreateOpen(true);
        }}
        onEdit={(org) => {
          setFormError(null);
          setEditingOrg(org);
        }}
        onDelete={(org) => {
          setDeleteError(null);
          setDeletingOrg(org);
        }}
        onManageMembers={(org) => setMembersOrg(org)}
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

      <OrganizationFormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setFormError(null);
        }}
        onSubmit={(input) => createMutation.mutate(input as CreateOrgInput)}
        isSubmitting={createMutation.isPending}
        error={formError}
      />

      <OrganizationFormDialog
        open={editingOrg !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingOrg(null);
            setFormError(null);
          }
        }}
        org={editingOrg ?? undefined}
        onSubmit={(input) => {
          if (editingOrg) {
            updateMutation.mutate({ orgId: editingOrg.id, input });
          }
        }}
        isSubmitting={updateMutation.isPending}
        error={formError}
      />

      <DeleteOrgAlertDialog
        org={deletingOrg}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingOrg(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => {
          if (deletingOrg) deleteMutation.mutate(deletingOrg.id);
        }}
        isDeleting={deleteMutation.isPending}
        error={deleteError}
      />

      <OrgMembersDialog org={membersOrg} onOpenChange={(open) => !open && setMembersOrg(null)} />
    </div>
  );
}
