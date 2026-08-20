"use client";

import { useState } from "react";
import { MessageSquare, RefreshCw } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardAction, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/status-chip";
import { ApiError } from "@/lib/api-client";
import { bindSlackChannel, getSlackConnection, getSlackInstallUrl, slackKeys } from "@/lib/slack-api";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

/** Self-contained (own query/mutations), matching every other project route's convention — see ProjectGithubSection. */
export function ProjectSlackSection({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [channelId, setChannelId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const connectionQuery = useQuery({
    queryKey: slackKeys.connection(projectId),
    queryFn: () => getSlackConnection(projectId),
  });
  const connection = connectionQuery.data ?? null;

  function invalidateConnection() {
    queryClient.invalidateQueries({ queryKey: slackKeys.connection(projectId) });
  }

  const connectMutation = useMutation({
    mutationFn: () => getSlackInstallUrl(projectId),
    onSuccess: (url) => {
      window.location.href = url;
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  const bindMutation = useMutation({
    mutationFn: (id: string) => bindSlackChannel(projectId, id),
    onSuccess: () => {
      invalidateConnection();
      setError(null);
      setChannelId("");
    },
    onError: (err) => setError(toErrorMessage(err)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Slack</CardTitle>
        <CardDescription>Connect a Slack workspace so @mentions and DMs in a bound channel can ask questions about this project.</CardDescription>
        <CardAction>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => invalidateConnection()}
            disabled={connectionQuery.isFetching}
            aria-label="Refresh connection status"
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {connectionQuery.isLoading ? (
          <div className="h-8 w-full animate-pulse rounded bg-muted" />
        ) : connection?.connected ? (
          <>
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="size-4 text-muted-foreground" />
                <span className="text-sm font-medium">{connection.teamName ?? "Connected workspace"}</span>
                <StatusChip status="success" label="Connected" />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">
                {connection.channelId ? "Bound channel" : "Bind a channel"}
              </p>
              {connection.channelId ? (
                <p className="text-sm text-muted-foreground">
                  Answering questions from channel <code className="text-foreground">{connection.channelId}</code>.
                  Bind a different channel ID below to change it.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No channel bound yet — the bot won&apos;t answer anywhere until one is. Copy a channel&apos;s ID from
                  Slack (right-click the channel → View channel details) and paste it below.
                </p>
              )}
              <div className="flex gap-2">
                <Input
                  value={channelId}
                  onChange={(event) => setChannelId(event.target.value)}
                  placeholder="C0123456789"
                  className="max-w-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bindMutation.mutate(channelId)}
                  disabled={!channelId.trim() || bindMutation.isPending}
                >
                  {bindMutation.isPending ? "Binding..." : "Bind channel"}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <Button size="sm" onClick={() => connectMutation.mutate()} disabled={connectMutation.isPending}>
            <MessageSquare className="size-4" />
            {connectMutation.isPending ? "Redirecting..." : "Connect Slack"}
          </Button>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
