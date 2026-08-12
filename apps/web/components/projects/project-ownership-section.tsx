"use client";

import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusChip } from "@/components/status-chip";
import { getOwnership, graphKeys, type OwnershipEntry } from "@/lib/graph-api";
import type { Project } from "@/lib/projects-api";

function formatShare(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function ownerLabel(owner: OwnershipEntry["owners"][number]): string {
  return owner.authorName ?? owner.authorEmail ?? "Unknown author";
}

function OwnershipRow({ entry }: { entry: OwnershipEntry }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{entry.path}</p>
        <p className="truncate text-xs text-muted-foreground">
          {entry.owners.map((owner) => `${ownerLabel(owner)} (${formatShare(owner.share)})`).join(" · ")}
        </p>
      </div>
      {/* Per-file signal only — never rendered as a ranking across people, per NFR-4.1. */}
      {entry.isKnowledgeIsland && <StatusChip status="warning" label="Single owner" />}
    </div>
  );
}

export function ProjectOwnershipSection({ project }: { project: Project }) {
  const query = useQuery({
    queryKey: graphKeys.ownership(project.id),
    queryFn: () => getOwnership(project.id),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-14 w-full animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    );
  }

  if (!query.data || query.data.files.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No commits ingested yet. Push a commit to the connected repository to see knowledge distribution here.
        </CardContent>
      </Card>
    );
  }

  const { files, knowledgeIslandCount } = query.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4" />
          Knowledge distribution
        </CardTitle>
        <CardDescription>
          Who wrote what, by file — {knowledgeIslandCount} of {files.length} file{files.length === 1 ? "" : "s"}{" "}
          {knowledgeIslandCount === 1 ? "has" : "have"} a single owner (bus-factor risk). Shown per file, never as a
          cross-team ranking.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {files.map((entry) => (
          <OwnershipRow key={entry.path} entry={entry} />
        ))}
      </CardContent>
    </Card>
  );
}
