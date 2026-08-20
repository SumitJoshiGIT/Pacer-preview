import { apiFetch, throwIfNotOk } from "./api-client";

export interface SlackConnection {
  connected: boolean;
  teamName?: string;
  channelId?: string;
}

export const slackKeys = {
  installUrl: (projectId: string) => ["projects", projectId, "slack", "install-url"] as const,
  connection: (projectId: string) => ["projects", projectId, "slack"] as const,
};

export async function getSlackInstallUrl(projectId: string): Promise<string> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/slack/install-url`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: { url: string } };
  return body.data.url;
}

export async function getSlackConnection(projectId: string): Promise<SlackConnection> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/slack`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: SlackConnection };
  return body.data;
}

export async function bindSlackChannel(projectId: string, channelId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/slack/channel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channelId }),
  });
  await throwIfNotOk(res);
}
