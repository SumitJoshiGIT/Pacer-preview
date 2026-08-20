"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useOrgsPicker } from "@/lib/use-orgs-picker";
import { useProject } from "@/lib/use-project";
import { StatusChip, type Status } from "@/components/status-chip";
import { ApiError } from "@/lib/api-client";
import type { ProjectStatus } from "@/lib/projects-api";

const PROJECT_STATUS_CHIP: Record<ProjectStatus, { status: Status; label: string }> = {
  draft: { status: "warning", label: "Draft" },
  active: { status: "success", label: "Active" },
  archived: { status: "neutral", label: "Archived" },
};

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

/**
 * The persistent chrome for every route under /dashboard/projects/[projectId]/*
 * — name/status/org/description header plus a "back to projects" link.
 * Rendered from that route segment's layout.tsx, so it mounts once and
 * survives navigating between tabs (each now a real route — see
 * dashboard-sidebar.tsx for the matching contextual nav), instead of
 * re-rendering on every tab switch the way the old client-state Tabs did.
 *
 * Fills the viewport below the root layout's h-11 top bar
 * (`h-[calc(100svh-2.75rem)]`) as a flex column, with the header sized to
 * its content and `{children}` taking a `flex-1 min-h-0` slot — this is
 * what lets a route like Graph size its own content to fill the remaining
 * height exactly, instead of being capped at an arbitrary fixed pixel box.
 */
export function ProjectShell({ projectId, children }: { projectId: string; children: ReactNode }) {
  const orgsPicker = useOrgsPicker();
  const orgs = orgsPicker.data?.items ?? [];
  const query = useProject(projectId);

  if (query.isLoading) {
    return (
      <div className="space-y-4 p-6">
        <div className="h-4 w-32 animate-pulse rounded bg-muted" />
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="space-y-4 p-6">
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
    <div className="flex h-[calc(100svh-2.75rem)] flex-col">
      <div className="shrink-0 space-y-4 border-b border-border p-6 pb-4">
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

      <div className="min-h-0 flex-1 overflow-auto p-6">{children}</div>
    </div>
  );
}
