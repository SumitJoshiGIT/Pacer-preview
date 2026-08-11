"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { CreateTeamInput, Team, UpdateTeamInput } from "@/lib/teams-api";

interface TeamFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  team?: Team;
  onSubmit: (input: CreateTeamInput | UpdateTeamInput) => void;
  isSubmitting: boolean;
  error: string | null;
}

export function TeamFormDialog({ open, onOpenChange, team, onSubmit, isSubmitting, error }: TeamFormDialogProps) {
  const isEdit = team !== undefined;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (open) {
      setName(team?.name ?? "");
      setDescription(team?.description ?? "");
    }
  }, [open, team]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ name, description: description.trim() ? description.trim() : undefined });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit team" : "New team"}</DialogTitle>
            <DialogDescription>
              {isEdit ? "Update this team's name or description." : "Teams group org members for granting project access in bulk."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="team-name">Name</Label>
              <Input id="team-name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="team-description">Description</Label>
              <Input id="team-description" value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isSubmitting || !name.trim()}>
              {isSubmitting ? "Saving..." : isEdit ? "Save changes" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
