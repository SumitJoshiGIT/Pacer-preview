"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getImpact, graphKeys, type ImpactEntry } from "@/lib/graph-api";
import type { Project } from "@/lib/projects-api";

function ownerLabel(entry: ImpactEntry): string {
  return entry.authorName ?? entry.authorEmail ?? "Unknown author";
}

function groupByPathPrefix(entries: ImpactEntry[]): [string, ImpactEntry[]][] {
  const groups = new Map<string, ImpactEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.pathPrefix) ?? [];
    list.push(entry);
    groups.set(entry.pathPrefix, list);
  }
  return [...groups.entries()];
}

// Every component renders alongside the score, always — this is the
// explainability contract (NFR-4.1): a score is never shown on its own.
function ImpactRow({ entry }: { entry: ImpactEntry }) {
  const { components } = entry;
  return (
    <div className="rounded-md border border-border px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{ownerLabel(entry)}</p>
        <p className="text-sm tabular-nums text-muted-foreground">score {entry.score}</p>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Diff size: {components.churnAdjustedDiffSize}</span>
        <span>Hotspot proximity: {components.hotspotProximity}</span>
        <span>Review engagement: {components.reviewEngagement === null ? "not yet available" : components.reviewEngagement}</span>
      </div>
    </div>
  );
}

export function ProjectImpactSection({ project }: { project: Project }) {
  const query = useQuery({
    queryKey: graphKeys.impact(project.id),
    queryFn: () => getImpact(project.id),
  });

  const groups = useMemo(() => (query.data ? groupByPathPrefix(query.data.entries) : []), [query.data]);

  if (query.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-16 w-full animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    );
  }

  if (!query.data || query.data.entries.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No commits ingested yet. Push a commit to the connected repository to see impact by section here.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="size-4" />
          Impact by section
        </CardTitle>
        <CardDescription>
          Every score breaks down into its inputs below it — never shown as a single number, never ranked across
          people.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {groups.map(([pathPrefix, entries]) => (
          <div key={pathPrefix} className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{pathPrefix}</p>
            <div className="space-y-2">
              {entries.map((entry) => (
                <ImpactRow key={`${pathPrefix}-${entry.authorEmail ?? entry.authorName ?? "unknown"}`} entry={entry} />
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
