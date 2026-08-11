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
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Org } from "@/lib/orgs-api";
import type { CreateProjectInput, Project, ProjectStatus, UpdateProjectInput } from "@/lib/projects-api";

const STATUS_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: Project;
  orgs: Org[];
  onSubmit: (input: CreateProjectInput | UpdateProjectInput) => void;
  isSubmitting: boolean;
  error: string | null;
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
  orgs,
  onSubmit,
  isSubmitting,
  error,
}: ProjectFormDialogProps) {
  const isEdit = project !== undefined;
  const [orgId, setOrgId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("draft");

  useEffect(() => {
    if (open) {
      setOrgId(project?.orgId ?? orgs[0]?.id ?? "");
      setName(project?.name ?? "");
      setDescription(project?.description ?? "");
      setStatus(project?.status ?? "draft");
    }
  }, [open, project, orgs]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isEdit) {
      // orgId is intentionally never included — the API doesn't accept it on PATCH.
      onSubmit({ name, description: description.trim() ? description.trim() : undefined, status });
    } else {
      onSubmit({
        orgId,
        name,
        description: description.trim() ? description.trim() : undefined,
        status,
      });
    }
  }

  const currentOrgName = project ? orgs.find((org) => org.id === project.orgId)?.name : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit project" : "New project"}</DialogTitle>
            <DialogDescription>
              {isEdit ? "Update this project's details." : "Projects belong to an organization."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Organization</Label>
              {isEdit ? (
                <p className="text-sm text-muted-foreground">{currentOrgName ?? project?.orgId}</p>
              ) : (
                <Select value={orgId} onValueChange={setOrgId} required>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select an organization" />
                  </SelectTrigger>
                  <SelectContent>
                    {orgs.map((org) => (
                      <SelectItem key={org.id} value={org.id}>
                        {org.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-name">Name</Label>
              <Input
                id="project-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-description">Description</Label>
              <Textarea
                id="project-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as ProjectStatus)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isSubmitting || !name.trim() || (!isEdit && !orgId)}>
              {isSubmitting ? "Saving..." : isEdit ? "Save changes" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
