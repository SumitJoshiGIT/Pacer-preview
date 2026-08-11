"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { ApiError } from "@/lib/api-client";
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
import { TeamFormDialog } from "./team-form-dialog";
import { DeleteTeamAlertDialog } from "./delete-team-alert-dialog";
import { TeamMembersDialog } from "./team-members-dialog";

const EMPTY_TEAMS: Team[] = [];

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function TeamsTab({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<Team | null>(null);
  const [managingTeam, setManagingTeam] = useState<Team | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const teamsQuery = useQuery({ queryKey: teamKeys.list(orgId), queryFn: () => listTeams(orgId) });
  const allTeams = teamsQuery.data ?? EMPTY_TEAMS;

  // listTeams(orgId) already returns every team for the org unpaginated, so
  // filtering client-side (unlike Projects/Organizations, which page
  // server-side) never misses results — no debounce needed either, this is
  // just an in-memory filter over an already-small list.
  const teams = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allTeams;
    return allTeams.filter((team) => team.name.toLowerCase().includes(q));
  }, [allTeams, search]);

  function invalidate() {
    return queryClient.invalidateQueries({ queryKey: teamKeys.list(orgId) });
  }

  const createMutation = useMutation({
    mutationFn: (input: CreateTeamInput) => createTeam(orgId, input),
    onSuccess: async (team) => {
      await invalidate();
      setCreateOpen(false);
      setFormError(null);
      toast.success(`Created team "${team.name}"`);
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setFormError(message);
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ teamId, input }: { teamId: string; input: UpdateTeamInput }) => updateTeam(teamId, input),
    onSuccess: async () => {
      await invalidate();
      setEditingTeam(null);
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
    mutationFn: (teamId: string) => deleteTeam(teamId),
    onSuccess: async () => {
      const deletedName = deletingTeam?.name;
      await invalidate();
      setDeletingTeam(null);
      setDeleteError(null);
      toast.success(deletedName ? `Deleted team "${deletedName}"` : "Team deleted");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setDeleteError(message);
      toast.error(message);
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted-foreground">
            {teams.length > 0 ? `${teams.length} team${teams.length === 1 ? "" : "s"}` : ""}
          </p>
          {allTeams.length > 0 && (
            <SearchInput value={search} onChange={setSearch} placeholder="Search teams..." className="w-48" />
          )}
        </div>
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
          {allTeams.length === 0
            ? "No teams yet — group members to grant them project access in bulk."
            : "No teams match your search."}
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
