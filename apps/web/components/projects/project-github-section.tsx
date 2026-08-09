"use client";

import { useState } from "react";
import { GitBranch, RefreshCw, Unlink } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardAction, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusChip, type Status } from "@/components/status-chip";
import { ApiError } from "@/lib/api-client";
import {
  addRepository,
  getCandidates,
  getEvents,
  getInstallUrl,
  getRepository,
  githubKeys,
  removeRepository,
  type RepositoryState,
} from "@/lib/github-api";
import type { Project } from "@/lib/projects-api";

const REPO_STATE_CHIP: Record<RepositoryState, { status: Status; label: string }> = {
  connected: { status: "success", label: "Connected" },
  indexing: { status: "processing", label: "Indexing" },
  indexed: { status: "success", label: "Indexed" },
  live_webhook: { status: "success", label: "Live" },
  disabled: { status: "neutral", label: "Disabled" },
  error: { status: "error", label: "Error" },
};

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ProjectGithubSection({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const repoQuery = useQuery({
    queryKey: githubKeys.repository(project.id),
    queryFn: () => getRepository(project.id),
  });
  const repo = repoQuery.data ?? null;

  const candidatesQuery = useQuery({
    queryKey: githubKeys.candidates(project.id),
    queryFn: () => getCandidates(project.id),
    enabled: repo === null,
  });

  const eventsQuery = useQuery({
    queryKey: githubKeys.events(project.id),
    queryFn: () => getEvents(project.id),
    enabled: repo !== null,
    // Polling, not a general app default — this panel exists specifically so
    // you can watch webhook deliveries arrive live while verifying the
    // install → add repo → receive updates pipeline.
    refetchInterval: repo !== null ? 8000 : false,
  });

  function invalidateRepoState() {
    queryClient.invalidateQueries({ queryKey: githubKeys.repository(project.id) });
    queryClient.invalidateQueries({ queryKey: githubKeys.candidates(project.id) });
  }

  const connectMutation = useMutation({
    mutationFn: () => getInstallUrl(project.id),
    onSuccess: (url) => {
      window.location.href = url;
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const attachMutation = useMutation({
    mutationFn: (candidate: { githubRepoId: string; fullName: string; installationId: string }) =>
      addRepository(project.id, candidate),
    onSuccess: () => {
      invalidateRepoState();
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const disconnectMutation = useMutation({
    mutationFn: () => removeRepository(project.id),
    onSuccess: () => {
      invalidateRepoState();
      setError(null);
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>GitHub</CardTitle>
        <CardDescription>Connect a repository to receive push, PR, and issue events for this project.</CardDescription>
        <CardAction>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => invalidateRepoState()}
            disabled={repoQuery.isFetching}
            aria-label="Refresh connection status"
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {repoQuery.isLoading ? (
          <div className="h-8 w-full animate-pulse rounded bg-muted" />
        ) : repo ? (
          <>
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
              <div className="flex items-center gap-2">
                <GitBranch className="size-4 text-muted-foreground" />
                <span className="text-sm font-medium">{repo.fullName}</span>
                <StatusChip status={REPO_STATE_CHIP[repo.state].status} label={REPO_STATE_CHIP[repo.state].label} />
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => disconnectMutation.mutate()}
                disabled={disconnectMutation.isPending}
              >
                <Unlink className="size-4" />
                Disconnect
              </Button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Recent events</p>
                <Button variant="ghost" size="icon-sm" onClick={() => eventsQuery.refetch()} aria-label="Refresh events">
                  <RefreshCw className="size-3.5" />
                </Button>
              </div>
              {eventsQuery.isLoading ? (
                <div className="h-16 w-full animate-pulse rounded bg-muted" />
              ) : !eventsQuery.data || eventsQuery.data.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No events yet. Push a commit or open a PR on {repo.fullName} to see it show up here.
                </p>
              ) : (
                <ul className="space-y-1">
                  {eventsQuery.data.map((event) => (
                    <li
                      key={event.id}
                      className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-sm"
                    >
                      <span>
                        <span className="font-medium">{event.eventType}</span>
                        {event.action && <span className="text-muted-foreground"> · {event.action}</span>}
                        {event.entityId && <span className="text-muted-foreground"> · {event.entityId}</span>}
                      </span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(event.receivedAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <>
            <Button size="sm" onClick={() => connectMutation.mutate()} disabled={connectMutation.isPending}>
              <GitBranch className="size-4" />
              {connectMutation.isPending ? "Redirecting..." : "Connect GitHub"}
            </Button>

            {!candidatesQuery.isLoading && candidatesQuery.data && candidatesQuery.data.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Or attach a repository already available from this organization's GitHub installations:
                </p>
                <ul className="space-y-1.5">
                  {candidatesQuery.data.map((candidate) => (
                    <li
                      key={candidate.githubRepoId}
                      className="flex items-center justify-between rounded-md border border-border px-3 py-2"
                    >
                      <span className="text-sm">{candidate.fullName}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => attachMutation.mutate(candidate)}
                        disabled={attachMutation.isPending}
                      >
                        Attach
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
