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
import type { CreateOrgInput, Org, UpdateOrgInput } from "@/lib/orgs-api";

interface OrganizationFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  org?: Org;
  onSubmit: (input: CreateOrgInput | UpdateOrgInput) => void;
  isSubmitting: boolean;
  error: string | null;
}

export function OrganizationFormDialog({
  open,
  onOpenChange,
  org,
  onSubmit,
  isSubmitting,
  error,
}: OrganizationFormDialogProps) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const isEdit = org !== undefined;

  // Reset the form fields whenever the dialog opens (create) or opens on a
  // different org (edit) — not just once on mount, since the same dialog
  // instance is reused across multiple edit targets.
  useEffect(() => {
    if (open) {
      setName(org?.name ?? "");
      setSlug(org?.slug ?? "");
    }
  }, [open, org]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ name, slug: slug.trim() ? slug.trim() : undefined });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit organization" : "New organization"}</DialogTitle>
            <DialogDescription>
              {isEdit
                ? "Update this organization's name or slug."
                : "Organizations group the projects your team works on."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="org-name">Name</Label>
              <Input
                id="org-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="org-slug">Slug</Label>
              <Input
                id="org-slug"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                pattern="^[a-z0-9-]+$"
                placeholder="auto-generated from name if left blank"
              />
              <p className="text-xs text-muted-foreground">
                Lowercase letters, numbers, and hyphens only.
              </p>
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
