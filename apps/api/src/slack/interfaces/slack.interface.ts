export interface SlackConnection {
  connected: boolean;
  teamName?: string;
  channelId?: string;
}

export interface SlackInstallationRow {
  id: string;
  org_id: string;
  team_id: string;
  team_name: string | null;
  bot_user_id: string;
  bot_access_token_encrypted: string;
}
