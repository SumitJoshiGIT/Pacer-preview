"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { KpiCard } from "@/components/kpi-card";
import type { Status } from "@/components/status-chip";
import { getEvents, githubKeys } from "@/lib/github-api";
import { listProjectTasks, taskKeys, type TaskStatus } from "@/lib/tasks-api";
import type { Project } from "@/lib/projects-api";

// todo/in_progress/done map onto the same neutral/processing/success tokens
// StatusChip already uses everywhere else (see the Overview page's
// pipelineStages block) — no new color semantics introduced for this tab.
const TASK_STATUS_META: Record<TaskStatus, { label: string; status: Status }> = {
  todo: { label: "Todo", status: "neutral" },
  in_progress: { label: "In progress", status: "processing" },
  done: { label: "Done", status: "success" },
};

const TASK_STATUS_ORDER: TaskStatus[] = ["todo", "in_progress", "done"];

export function ProjectAnalyticsSection({ project }: { project: Project }) {
  const tasksQuery = useQuery({
    queryKey: taskKeys.list(project.id),
    queryFn: () => listProjectTasks(project.id),
  });

  // Same query key ProjectGithubSection's events panel already uses — React
  // Query dedupes this against that request instead of double-fetching.
  const eventsQuery = useQuery({
    queryKey: githubKeys.events(project.id),
    queryFn: () => getEvents(project.id, 50),
  });

  const statusCounts = useMemo(() => {
    const counts: Record<TaskStatus, number> = { todo: 0, in_progress: 0, done: 0 };
    for (const task of tasksQuery.data ?? []) {
      counts[task.status] += 1;
    }
    return counts;
  }, [tasksQuery.data]);

  const totalTasks = tasksQuery.data?.length ?? 0;

  const eventBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of eventsQuery.data ?? []) {
      counts.set(event.eventType, (counts.get(event.eventType) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [eventsQuery.data]);

  const maxEventCount = eventBreakdown[0]?.[1] ?? 0;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-3">
        {tasksQuery.isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 w-full animate-pulse rounded-xl bg-muted" />
          ))
        ) : (
          TASK_STATUS_ORDER.map((status) => {
            const meta = TASK_STATUS_META[status];
            return (
              <KpiCard
                key={status}
                title={meta.label}
                value={String(statusCounts[status])}
                hint={totalTasks > 0 ? `${Math.round((statusCounts[status] / totalTasks) * 100)}% of ${totalTasks} tasks` : "No tasks yet"}
                status={{ status: meta.status, label: meta.label }}
              />
            );
          })
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>GitHub activity</CardTitle>
          <CardDescription>Event volume by type, from the most recent deliveries for this project.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {eventsQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-6 w-full animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : eventBreakdown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No GitHub events recorded yet for this project.</p>
          ) : (
            eventBreakdown.map(([eventType, count]) => (
              <div key={eventType}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-medium">{eventType}</span>
                  <span className="text-muted-foreground">{count}</span>
                </div>
                <Progress value={(count / maxEventCount) * 100} className="mt-1" />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
