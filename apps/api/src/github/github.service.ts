import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import type { Queue } from 'bullmq';
import type { IngestionJob } from '@aetherintel/shared';
import { PG_POOL } from '../database/database.module';
import { INGESTION_QUEUE } from '../queue/queue.module';
import { throwOnPgWriteError } from '../database/pg-errors';
import { AddRepositoryDto } from './dto/add-repository.dto';
import {
  GithubRepoCandidate,
  IngestionEventSummary,
  Repository,
  RepositoryState,
} from './interfaces/github.interface';

interface RepositoryRow {
  id: string;
  project_id: string;
  github_repo_id: string;
  full_name: string;
  installation_id: string;
  state: RepositoryState;
  head_sha: string | null;
  created_at: string;
  updated_at: string;
}

function mapRepositoryRow(row: RepositoryRow): Repository {
  return {
    id: row.id,
    projectId: row.project_id,
    githubRepoId: row.github_repo_id,
    fullName: row.full_name,
    installationId: row.installation_id,
    state: row.state,
    headSha: row.head_sha ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface IngestionEventRow {
  id: string;
  event_type: string;
  action: string | null;
  delivery_id: string;
  repository_full_name: string | null;
  entity_id: string | null;
  received_at: string;
}

function mapIngestionEventRow(row: IngestionEventRow): IngestionEventSummary {
  return {
    id: row.id,
    eventType: row.event_type,
    action: row.action ?? undefined,
    deliveryId: row.delivery_id,
    repositoryFullName: row.repository_full_name ?? undefined,
    entityId: row.entity_id ?? undefined,
    receivedAt: row.received_at,
  };
}

// Maps a one-time install `state` token to the project that initiated it —
// GitHub's setup-callback redirect echoes this token back, letting us
// resolve "which of our projects was this install started from" without
// signing/verifying a JWT for it. In-memory only (lost on API restart):
// acceptable here since a lost token just means the user reconnects, not a
// security or data-loss issue. TTL bounds growth from abandoned attempts.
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

@Injectable()
export class GithubService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(INGESTION_QUEUE) private readonly ingestionQueue: Queue<IngestionJob>,
  ) {}

  private get appSlug(): string {
    const slug = process.env.GITHUB_APP_SLUG;
    if (!slug) {
      throw new Error('GITHUB_APP_SLUG is not configured');
    }
    return slug;
  }

  private get webhookSecret(): string {
    const secret = process.env.GITHUB_APP_WEBHOOK_SECRET;
    if (!secret) {
      throw new Error('GITHUB_APP_WEBHOOK_SECRET is not configured');
    }
    return secret;
  }

  buildInstallUrl(projectId: string): string {
    pruneExpiredSessions();
    const token = randomUUID();
    installSessions.set(token, { projectId, createdAt: Date.now() });
    return `https://github.com/apps/${this.appSlug}/installations/new?state=${token}`;
  }

  /** Verifies X-Hub-Signature-256 against the raw request body. Never trusts a missing/malformed header. */
  verifySignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    if (!signatureHeader?.startsWith('sha256=')) {
      return false;
    }
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    const expectedBuf = Buffer.from(`sha256=${expected}`);
    const actualBuf = Buffer.from(signatureHeader);
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return timingSafeEqual(expectedBuf, actualBuf);
  }

  /**
   * GitHub's post-install browser redirect. Resolves the state token back to
   * a project (if the token is still valid) and backfills that project's org
   * onto the github_installations row — which the webhook side may have
   * already created with org_id = null, since webhooks frequently arrive
   * before this browser redirect does.
   */
  async handleSetupCallback(installationId: string, state: string | undefined): Promise<string> {
    const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    const session = state ? installSessions.get(state) : undefined;
    if (state) {
      installSessions.delete(state);
    }

    if (!session) {
      return `${webOrigin}/dashboard/projects?github_setup=unknown`;
    }

    const projectResult = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
      session.projectId,
    ]);
    const orgId = projectResult.rows[0]?.org_id;

    if (orgId) {
      await this.pool.query(
        `INSERT INTO github_installations (installation_id, org_id)
         VALUES ($1, $2)
         ON CONFLICT (installation_id) DO UPDATE SET org_id = $2, updated_at = now()`,
        [installationId, orgId],
      );
    }

    return `${webOrigin}/dashboard/projects/${session.projectId}?github_setup=complete`;
  }

  /**
   * Verified webhook event: claim idempotency, log to ingestion_events, for
   * installation events refresh that installation's cached repo list, then
   * enqueue an IngestionJob onto QUEUE_NAMES.ingestion for apps/worker to
   * pick up. Deliberately does NOT mark the delivery done here — that's
   * apps/worker's job (PostgresIdempotencyStore.markProcessed, once it has
   * actually processed the event), per the intake-claims/worker-completes
   * split documented in architecture/08-github-integration.md. This method
   * only ever claims (sets status='processing'); if `.add()` throws (e.g.
   * Redis down), the delivery stays claimable so GitHub's own webhook
   * redelivery can retry the whole thing instead of the event being lost.
   */
  async handleWebhookEvent(eventType: string, deliveryId: string, payload: Record<string, unknown>): Promise<void> {
    const claimed = await this.claimDelivery(deliveryId);
    if (!claimed) {
      return; // already processed — GitHub redelivery or duplicate
    }

    const installationId = extractInstallationId(payload);
    const repo = extractRepository(payload);
    const action = typeof payload.action === 'string' ? payload.action : null;
    const entityId = extractEntityId(eventType, payload);

    let orgId: string | undefined;
    if (installationId) {
      const result = await this.pool.query<{ org_id: string | null }>(
        `SELECT org_id FROM github_installations WHERE installation_id = $1`,
        [installationId],
      );
      orgId = result.rows[0]?.org_id ?? undefined;
    }
    const tenantId = orgId ?? (installationId ? `installation:${installationId}` : 'unknown');

    await this.pool.query(
      `INSERT INTO ingestion_events
         (tenant_id, source, event_type, action, delivery_id, idempotency_key,
          github_repository_id, repository_full_name, installation_id, entity_id, payload, received_at)
       VALUES ($1, 'github', $2, $3, $4, $4, $5, $6, $7, $8, $9, now())`,
      [
        tenantId,
        eventType,
        action,
        deliveryId,
        repo?.githubRepoId ?? null,
        repo?.fullName ?? null,
        installationId ?? null,
        entityId,
        JSON.stringify(payload),
      ],
    );

    if (eventType === 'installation' || eventType === 'installation_repositories') {
      await this.syncInstallationRepos(payload);
    }

    const job: IngestionJob = {
      source: 'github',
      eventType,
      action,
      tenantId,
      deliveryId,
      idempotencyKey: deliveryId,
      repositoryId: repo ? Number(repo.githubRepoId) : null,
      repositoryFullName: repo?.fullName ?? null,
      installationId: installationId ? Number(installationId) : null,
      entityId,
      payload,
      receivedAt: new Date().toISOString(),
    };
    // deliveryId as the BullMQ jobId gives free producer-side dedup — .add()
    // with an existing jobId is a no-op, so a retried claim can't double-enqueue.
    await this.ingestionQueue.add('github-event', job, { jobId: deliveryId });
  }

  private async claimDelivery(deliveryId: string): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO ingestion_idempotency (delivery_id, idempotency_key, source, status, claimed_at)
       VALUES ($1, $1, 'github', 'processing', now())
       ON CONFLICT (delivery_id) DO UPDATE
         SET status = 'processing', claimed_at = now()
         WHERE ingestion_idempotency.status <> 'done'
       RETURNING delivery_id`,
      [deliveryId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  private async syncInstallationRepos(payload: Record<string, unknown>): Promise<void> {
    const installation = payload.installation as Record<string, unknown> | undefined;
    if (!installation?.id) {
      return;
    }
    const installationId = String(installation.id);
    const account = installation.account as Record<string, unknown> | undefined;

    // Ensure a row exists even if the setup callback hasn't run yet (org_id
    // stays null until it does).
    await this.pool.query(
      `INSERT INTO github_installations (installation_id, account_login, account_type)
       VALUES ($1, $2, $3)
       ON CONFLICT (installation_id) DO UPDATE
         SET account_login = COALESCE($2, github_installations.account_login),
             account_type = COALESCE($3, github_installations.account_type),
             updated_at = now()`,
      [installationId, (account?.login as string) ?? null, (account?.type as string) ?? null],
    );

    const added = extractRepoList(payload.repositories) ?? extractRepoList(payload.repositories_added) ?? [];
    const removed = extractRepoList(payload.repositories_removed) ?? [];
    // `installation` (action "created") payloads carry the full current
    // list; `installation_repositories` payloads carry only the delta.
    const replaceAll = payload.action === 'created' || payload.action === undefined;

    const existing = await this.pool.query<{ available_repos: GithubRepoCandidate[] }>(
      `SELECT available_repos FROM github_installations WHERE installation_id = $1`,
      [installationId],
    );
    const current: GithubRepoCandidate[] = existing.rows[0]?.available_repos ?? [];

    const removedIds = new Set(removed.map((r) => r.githubRepoId));
    const base = replaceAll ? [] : current.filter((r) => !removedIds.has(r.githubRepoId));
    const merged = new Map(base.map((r) => [r.githubRepoId, r]));
    for (const repo of added) {
      merged.set(repo.githubRepoId, { ...repo, installationId });
    }

    await this.pool.query(
      `UPDATE github_installations SET available_repos = $2, updated_at = now() WHERE installation_id = $1`,
      [installationId, JSON.stringify([...merged.values()])],
    );
  }

  async getCandidates(projectId: string): Promise<GithubRepoCandidate[]> {
    const orgId = await this.requireProjectOrgId(projectId);

    const installations = await this.pool.query<{ available_repos: GithubRepoCandidate[] }>(
      `SELECT available_repos FROM github_installations WHERE org_id = $1`,
      [orgId],
    );
    // github_repo_id is globally unique on `repositories` (one repo can only
    // ever belong to one of our projects), so this exclusion isn't org-scoped.
    const attached = await this.pool.query<{ github_repo_id: string }>(`SELECT github_repo_id FROM repositories`);
    const attachedIds = new Set(attached.rows.map((r) => r.github_repo_id));

    const seen = new Set<string>();
    const candidates: GithubRepoCandidate[] = [];
    for (const row of installations.rows) {
      for (const repo of row.available_repos ?? []) {
        if (attachedIds.has(repo.githubRepoId) || seen.has(repo.githubRepoId)) {
          continue;
        }
        seen.add(repo.githubRepoId);
        candidates.push(repo);
      }
    }
    return candidates;
  }

  async getRepository(projectId: string): Promise<Repository | null> {
    const result = await this.pool.query<RepositoryRow>(`SELECT * FROM repositories WHERE project_id = $1`, [
      projectId,
    ]);
    return result.rows[0] ? mapRepositoryRow(result.rows[0]) : null;
  }

  async addRepository(projectId: string, dto: AddRepositoryDto): Promise<Repository> {
    try {
      const result = await this.pool.query<RepositoryRow>(
        `INSERT INTO repositories (project_id, github_repo_id, full_name, installation_id)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [projectId, dto.githubRepoId, dto.fullName, dto.installationId],
      );
      return mapRepositoryRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, {
        conflict: 'This repository is already connected to a project',
        missingRef: 'Project not found',
      });
    }
  }

  async removeRepository(projectId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM repositories WHERE project_id = $1 RETURNING id`, [
      projectId,
    ]);
    if (result.rowCount === 0) {
      throw new NotFoundException('No repository connected to this project');
    }
  }

  async getRecentEvents(projectId: string, limit: number): Promise<IngestionEventSummary[]> {
    const repo = await this.getRepository(projectId);
    if (!repo) {
      return [];
    }
    const result = await this.pool.query<IngestionEventRow>(
      `SELECT * FROM ingestion_events WHERE github_repository_id = $1 ORDER BY received_at DESC LIMIT $2`,
      [repo.githubRepoId, limit],
    );
    return result.rows.map(mapIngestionEventRow);
  }

  private async requireProjectOrgId(projectId: string): Promise<string> {
    const result = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
      projectId,
    ]);
    if (result.rows.length === 0) {
      throw new NotFoundException('Project not found');
    }
    return result.rows[0].org_id;
  }
}

function extractInstallationId(payload: Record<string, unknown>): string | undefined {
  const installation = payload.installation as Record<string, unknown> | undefined;
  return installation?.id !== undefined ? String(installation.id) : undefined;
}

function extractRepository(
  payload: Record<string, unknown>,
): { githubRepoId: string; fullName: string } | undefined {
  const repo = payload.repository as Record<string, unknown> | undefined;
  if (!repo?.id) {
    return undefined;
  }
  return { githubRepoId: String(repo.id), fullName: String(repo.full_name ?? '') };
}

function extractEntityId(eventType: string, payload: Record<string, unknown>): string | null {
  switch (eventType) {
    case 'push': {
      const after = payload.after;
      return typeof after === 'string' ? after : null;
    }
    case 'pull_request':
    case 'pull_request_review':
    case 'pull_request_review_comment': {
      const pr = payload.pull_request as Record<string, unknown> | undefined;
      return pr?.number !== undefined ? String(pr.number) : null;
    }
    case 'issues':
    case 'issue_comment': {
      const issue = payload.issue as Record<string, unknown> | undefined;
      return issue?.number !== undefined ? String(issue.number) : null;
    }
    case 'installation':
    case 'installation_repositories': {
      const installation = payload.installation as Record<string, unknown> | undefined;
      return installation?.id !== undefined ? String(installation.id) : null;
    }
    default:
      return null;
  }
}

function extractRepoList(value: unknown): GithubRepoCandidate[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value
    .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null && 'id' in r)
    .map((r) => ({
      githubRepoId: String(r.id),
      fullName: String((r as { full_name?: unknown }).full_name ?? ''),
      installationId: '',
    }));
}
