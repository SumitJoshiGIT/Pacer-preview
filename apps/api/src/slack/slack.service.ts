import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import type { Queue } from 'bullmq';
import type { SlackQueryJob } from '@aetherintel/shared';
import { PG_POOL } from '../database/database.module';
import { SLACK_QUERY_QUEUE } from '../queue/queue.module';
import { SHARED_CRYPTO, type SharedCryptoGateway } from '../common/shared-crypto.provider';
import { SlackConnection } from './interfaces/slack.interface';

// Same in-memory state-token pattern as GithubService's installSessions —
// GitHub's own docstring reasoning applies verbatim here: a lost token on
// API restart just means the user reconnects, not a security/data-loss
// issue, so this doesn't need to survive process restarts.
const INSTALL_SESSION_TTL_MS = 15 * 60 * 1000;
const installSessions = new Map<string, { projectId: string; createdAt: number }>();

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, session] of installSessions) {
    if (now - session.createdAt > INSTALL_SESSION_TTL_MS) {
      installSessions.delete(token);
    }
  }
}

// users:read/users:read.email for identity-link matching (§5 of the plan),
// team:read for the workspace name shown in the web UI, the rest for
// reading/replying to @mentions and DMs.
const BOT_SCOPES =
  'app_mentions:read,channels:history,groups:history,im:history,mpim:history,chat:write,users:read,users:read.email,team:read';

const SIGNATURE_MAX_AGE_SECONDS = 5 * 60;

interface SlackOAuthAccessResponse {
  ok: boolean;
  access_token?: string;
  bot_user_id?: string;
  team?: { id: string; name?: string };
}

interface SlackMember {
  id: string;
  is_bot?: boolean;
  deleted?: boolean;
  profile?: { email?: string };
}

interface SlackUsersListResponse {
  ok: boolean;
  members?: SlackMember[];
  response_metadata?: { next_cursor?: string };
}

@Injectable()
export class SlackService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(SLACK_QUERY_QUEUE) private readonly slackQueryQueue: Queue<SlackQueryJob>,
    @Inject(SHARED_CRYPTO) private readonly crypto: SharedCryptoGateway
  ) {}

  buildInstallUrl(projectId: string): string {
    pruneExpiredSessions();
    const token = randomUUID();
    installSessions.set(token, { projectId, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: process.env.SLACK_CLIENT_ID ?? '',
      scope: BOT_SCOPES,
      state: token,
      redirect_uri: process.env.SLACK_REDIRECT_URI ?? ''
    });
    return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
  }

  /**
   * v0:{timestamp}:{rawBody} HMAC-SHA256 against SLACK_SIGNING_SECRET, same
   * shape as GithubService.verifySignature — plus a timestamp freshness
   * check GitHub's webhook has no equivalent of, since Slack's docs require
   * it (replay protection): a signature is valid syntax-wise but still
   * rejected if X-Slack-Request-Timestamp is more than 5 minutes old.
   */
  verifySignature(rawBody: Buffer, timestampHeader: string | undefined, signatureHeader: string | undefined): boolean {
    if (!timestampHeader || !signatureHeader?.startsWith('v0=')) {
      return false;
    }
    const timestamp = Number(timestampHeader);
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > SIGNATURE_MAX_AGE_SECONDS) {
      return false;
    }
    const signingSecret = process.env.SLACK_SIGNING_SECRET;
    if (!signingSecret) {
      return false;
    }
    const base = `v0:${timestampHeader}:${rawBody.toString('utf8')}`;
    const expected = `v0=${createHmac('sha256', signingSecret).update(base).digest('hex')}`;
    const expectedBuf = Buffer.from(expected);
    const actualBuf = Buffer.from(signatureHeader);
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return timingSafeEqual(expectedBuf, actualBuf);
  }

  /** Slack's post-install browser redirect — resolves the state token, exchanges code for a bot token, stores it encrypted, links identities. */
  async handleOAuthCallback(code: string | undefined, state: string | undefined): Promise<string> {
    const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    const session = state ? installSessions.get(state) : undefined;
    if (state) {
      installSessions.delete(state);
    }
    if (!session || !code) {
      return `${webOrigin}/dashboard/projects?slack_setup=unknown`;
    }

    const projectResult = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
      session.projectId
    ]);
    const orgId = projectResult.rows[0]?.org_id;
    if (!orgId) {
      return `${webOrigin}/dashboard/projects/${session.projectId}?slack_setup=unknown`;
    }

    const response = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.SLACK_CLIENT_ID ?? '',
        client_secret: process.env.SLACK_CLIENT_SECRET ?? '',
        code,
        redirect_uri: process.env.SLACK_REDIRECT_URI ?? ''
      })
    });
    const data = (await response.json()) as SlackOAuthAccessResponse;

    if (!data.ok || !data.access_token || !data.bot_user_id || !data.team) {
      return `${webOrigin}/dashboard/projects/${session.projectId}?slack_setup=failed`;
    }

    await this.pool.query(
      `INSERT INTO slack_installations (org_id, team_id, team_name, bot_user_id, bot_access_token_encrypted)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (org_id, team_id) DO UPDATE SET
         team_name = $3, bot_user_id = $4, bot_access_token_encrypted = $5, updated_at = now()`,
      [orgId, data.team.id, data.team.name ?? null, data.bot_user_id, this.crypto.encrypt(data.access_token)]
    );

    // Best-effort — a failure here shouldn't fail the whole install; the
    // bot still works, just names owners in plain text instead of
    // @mentioning them until this succeeds (e.g. on a manual retry later).
    try {
      await this.linkIdentities(orgId, data.access_token);
    } catch (err) {
      console.error('[slack] identity-link matching failed after install', err);
    }

    return `${webOrigin}/dashboard/projects/${session.projectId}?slack_setup=complete`;
  }

  /**
   * Matches Slack workspace members' emails against commit_trees.author_email
   * for this org's repos — the only identity signal available (see the
   * Slack bot plan's Context section for why this can't join against
   * this app's own `users` table). Only push-derived, real-email authors
   * are catchable; PR/review-only contributors stay unlinked.
   */
  private async linkIdentities(orgId: string, botToken: string): Promise<void> {
    const members = await this.fetchWorkspaceMembers(botToken);
    for (const member of members) {
      if (!member.profile?.email) {
        continue;
      }
      const match = await this.pool.query(
        `SELECT 1
           FROM commit_trees ct
           JOIN repositories r ON r.id = ct.repository_id
           JOIN projects p ON p.id = r.project_id
          WHERE p.org_id = $1 AND ct.author_email = $2
          LIMIT 1`,
        [orgId, member.profile.email]
      );
      if (match.rowCount === 0) {
        continue;
      }
      await this.pool.query(
        `INSERT INTO slack_identity_links (org_id, git_author_email, slack_user_id, slack_user_email)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (org_id, git_author_email) DO UPDATE SET slack_user_id = $3, slack_user_email = $4`,
        [orgId, member.profile.email, member.id, member.profile.email]
      );
    }
  }

  private async fetchWorkspaceMembers(botToken: string): Promise<SlackMember[]> {
    const members: SlackMember[] = [];
    let cursor: string | undefined;
    do {
      const url = new URL('https://slack.com/api/users.list');
      url.searchParams.set('limit', '200');
      if (cursor) {
        url.searchParams.set('cursor', cursor);
      }
      const response = await fetch(url, { headers: { Authorization: `Bearer ${botToken}` } });
      const data = (await response.json()) as SlackUsersListResponse;
      if (!data.ok) {
        break;
      }
      for (const member of data.members ?? []) {
        if (!member.is_bot && !member.deleted) {
          members.push(member);
        }
      }
      cursor = data.response_metadata?.next_cursor || undefined;
    } while (cursor);
    return members;
  }

  async bindChannel(projectId: string, channelId: string): Promise<void> {
    const orgResult = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
      projectId
    ]);
    const orgId = orgResult.rows[0]?.org_id;
    if (!orgId) {
      throw new NotFoundException('Project not found');
    }

    const installationResult = await this.pool.query<{ id: string }>(
      `SELECT id FROM slack_installations WHERE org_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orgId]
    );
    const slackInstallationId = installationResult.rows[0]?.id;
    if (!slackInstallationId) {
      throw new NotFoundException('No Slack workspace connected to this org yet');
    }

    await this.pool.query(
      `INSERT INTO slack_channel_projects (channel_id, project_id, slack_installation_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (channel_id) DO UPDATE SET project_id = $2, slack_installation_id = $3`,
      [channelId, projectId, slackInstallationId]
    );
  }

  async getConnection(projectId: string): Promise<SlackConnection> {
    const orgResult = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
      projectId
    ]);
    const orgId = orgResult.rows[0]?.org_id;
    if (!orgId) {
      return { connected: false };
    }

    const installationResult = await this.pool.query<{ team_name: string | null }>(
      `SELECT team_name FROM slack_installations WHERE org_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orgId]
    );
    if (installationResult.rows.length === 0) {
      return { connected: false };
    }

    const channelResult = await this.pool.query<{ channel_id: string }>(
      `SELECT channel_id FROM slack_channel_projects WHERE project_id = $1`,
      [projectId]
    );

    return {
      connected: true,
      teamName: installationResult.rows[0].team_name ?? undefined,
      channelId: channelResult.rows[0]?.channel_id
    };
  }

  /**
   * Slack's `event_callback` envelope. Claims idempotency, filters to the
   * two event shapes worth answering (an @mention, or a DM), and enqueues
   * onto slack-query-events for apps/worker to actually answer — mirrors
   * GithubService.handleWebhookEvent's "claim, then hand off fast" shape,
   * since this also has to return within Slack's webhook ack window.
   */
  async handleEventCallback(body: Record<string, unknown>): Promise<void> {
    const eventId = typeof body.event_id === 'string' ? body.event_id : undefined;
    const teamId = typeof body.team_id === 'string' ? body.team_id : undefined;
    if (!eventId || !teamId) {
      return;
    }

    const claimed = await this.claimEvent(eventId);
    if (!claimed) {
      return; // already processed — Slack redelivery or duplicate
    }

    const event = (body.event as Record<string, unknown> | undefined) ?? {};
    if (typeof event.bot_id === 'string') {
      return; // ignore the bot's own messages — avoids an infinite loop
    }

    const isMention = event.type === 'app_mention';
    const isDirectMessage = event.type === 'message' && event.channel_type === 'im';
    if (!isMention && !isDirectMessage) {
      return;
    }

    const channelId = typeof event.channel === 'string' ? event.channel : undefined;
    const userId = typeof event.user === 'string' ? event.user : undefined;
    const threadTs = typeof event.ts === 'string' ? event.ts : undefined;
    const rawText = typeof event.text === 'string' ? event.text : '';
    // Strip the leading <@BOTUSERID> mention token an app_mention always carries.
    const question = rawText.replace(/^<@[^>]+>\s*/, '').trim();

    if (!channelId || !userId || !threadTs || !question) {
      return;
    }

    const job: SlackQueryJob = { eventId, teamId, channelId, userId, question, threadTs };
    await this.slackQueryQueue.add('slack-query', job, { jobId: eventId });
  }

  private async claimEvent(eventId: string): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO ingestion_idempotency (delivery_id, idempotency_key, source, status, claimed_at)
       VALUES ($1, $1, 'slack', 'processing', now())
       ON CONFLICT (delivery_id) DO UPDATE
         SET status = 'processing', claimed_at = now()
         WHERE ingestion_idempotency.status <> 'done'
       RETURNING delivery_id`,
      [eventId]
    );
    return (result.rowCount ?? 0) > 0;
  }
}
