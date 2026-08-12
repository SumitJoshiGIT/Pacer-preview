import { Test, TestingModule } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { GithubService } from './github.service';
import { PG_POOL } from '../database/database.module';
import { INGESTION_QUEUE } from '../queue/queue.module';

describe('GithubService', () => {
  let service: GithubService;
  const query = jest.fn();
  const queueAdd = jest.fn();
  const ORIGINAL_ENV = process.env;

  beforeEach(async () => {
    jest.resetAllMocks();
    process.env = {
      ...ORIGINAL_ENV,
      GITHUB_APP_WEBHOOK_SECRET: 'test-webhook-secret',
      GITHUB_APP_SLUG: 'aether-test',
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubService,
        { provide: PG_POOL, useValue: { query } },
        { provide: INGESTION_QUEUE, useValue: { add: queueAdd } },
      ],
    }).compile();

    service = module.get<GithubService>(GithubService);
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  function sign(body: string): string {
    return `sha256=${createHmac('sha256', 'test-webhook-secret').update(body).digest('hex')}`;
  }

  describe('verifySignature', () => {
    it('accepts a correctly signed body', () => {
      const body = Buffer.from(JSON.stringify({ hello: 'world' }));
      expect(service.verifySignature(body, sign(body.toString()))).toBe(true);
    });

    it('rejects when the signature does not match the body', () => {
      const body = Buffer.from(JSON.stringify({ hello: 'world' }));
      const wrongSignature = sign(JSON.stringify({ hello: 'tampered' }));
      expect(service.verifySignature(body, wrongSignature)).toBe(false);
    });

    it('rejects a missing signature header', () => {
      const body = Buffer.from('{}');
      expect(service.verifySignature(body, undefined)).toBe(false);
    });

    it('rejects a signature header without the sha256= prefix', () => {
      const body = Buffer.from('{}');
      const raw = createHmac('sha256', 'test-webhook-secret')
        .update('{}')
        .digest('hex');
      expect(service.verifySignature(body, raw)).toBe(false);
    });

    it('rejects a signature signed with the wrong secret', () => {
      const body = Buffer.from('{}');
      const wrongSecretSignature = `sha256=${createHmac('sha256', 'someone-elses-secret').update('{}').digest('hex')}`;
      expect(service.verifySignature(body, wrongSecretSignature)).toBe(false);
    });

    it('rejects a signature of a different length without throwing (timingSafeEqual would throw on length mismatch)', () => {
      const body = Buffer.from('{}');
      expect(service.verifySignature(body, 'sha256=tooshort')).toBe(false);
    });

    it('throws if GITHUB_APP_WEBHOOK_SECRET is not configured', () => {
      delete process.env.GITHUB_APP_WEBHOOK_SECRET;
      const body = Buffer.from('{}');
      expect(() => service.verifySignature(body, sign('{}'))).toThrow(
        'GITHUB_APP_WEBHOOK_SECRET is not configured',
      );
    });
  });

  describe('buildInstallUrl', () => {
    it('builds a github.com install URL carrying a fresh state token', () => {
      const url = service.buildInstallUrl('project-1');
      expect(url).toMatch(
        /^https:\/\/github\.com\/apps\/aether-test\/installations\/new\?state=[0-9a-f-]{36}$/,
      );
    });

    it('throws if GITHUB_APP_SLUG is not configured', () => {
      delete process.env.GITHUB_APP_SLUG;
      expect(() => service.buildInstallUrl('project-1')).toThrow(
        'GITHUB_APP_SLUG is not configured',
      );
    });
  });

  describe('handleSetupCallback', () => {
    it('redirects with github_setup=unknown when the state token is missing or unrecognized', async () => {
      const url = await service.handleSetupCallback(
        'install-1',
        'not-a-real-token',
      );
      expect(url).toBe(
        'http://localhost:3000/dashboard/projects?github_setup=unknown',
      );
      expect(query).not.toHaveBeenCalled();
    });

    it('redirects with github_setup=unknown when no state token is provided at all', async () => {
      const url = await service.handleSetupCallback('install-1', undefined);
      expect(url).toBe(
        'http://localhost:3000/dashboard/projects?github_setup=unknown',
      );
    });

    it('backfills org_id onto the installation and redirects to the project on a valid session', async () => {
      const state = service.buildInstallUrl('project-1').split('state=')[1];
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] }); // projects lookup
      query.mockResolvedValueOnce({ rows: [] }); // github_installations upsert

      const url = await service.handleSetupCallback('install-1', state);

      expect(url).toBe(
        'http://localhost:3000/dashboard/projects/project-1?github_setup=complete',
      );
      expect(query).toHaveBeenCalledTimes(2);
      expect(query.mock.calls[1][0]).toContain(
        'INSERT INTO github_installations',
      );
      expect(query.mock.calls[1][1]).toEqual(['install-1', 'org-1']);
    });

    it('skips the installation upsert when the project has no org_id yet, but still redirects to complete', async () => {
      const state = service.buildInstallUrl('project-1').split('state=')[1];
      query.mockResolvedValueOnce({ rows: [{ org_id: null }] });

      const url = await service.handleSetupCallback('install-1', state);

      expect(url).toBe(
        'http://localhost:3000/dashboard/projects/project-1?github_setup=complete',
      );
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('consumes the state token so it cannot be replayed', async () => {
      const state = service.buildInstallUrl('project-1').split('state=')[1];
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({ rows: [] });
      await service.handleSetupCallback('install-1', state);

      query.mockClear();
      const secondUrl = await service.handleSetupCallback('install-1', state);
      expect(secondUrl).toBe(
        'http://localhost:3000/dashboard/projects?github_setup=unknown',
      );
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('handleWebhookEvent', () => {
    function mockClaimSucceeds() {
      query.mockResolvedValueOnce({ rowCount: 1 }); // claimDelivery
    }

    it('skips processing entirely when the delivery was already claimed (duplicate/redelivery)', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // claimDelivery finds it already done

      await service.handleWebhookEvent('push', 'delivery-1', {
        after: 'abc123',
      });

      expect(query).toHaveBeenCalledTimes(1);
      expect(queueAdd).not.toHaveBeenCalled();
    });

    it('extracts the commit SHA as entity_id for a push event', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [] }); // ingestion_events insert

      await service.handleWebhookEvent('push', 'delivery-1', {
        after: 'sha-abc',
        repository: { id: 42, full_name: 'org/repo' },
      });

      const insertCall = query.mock.calls[1];
      expect(insertCall[0]).toContain('INSERT INTO ingestion_events');
      const [
        tenantId,
        eventType,
        action,
        deliveryId,
        repoId,
        repoFullName,
        installationId,
        entityId,
      ] = insertCall[1];
      expect({
        tenantId,
        eventType,
        action,
        deliveryId,
        repoId,
        repoFullName,
        installationId,
        entityId,
      }).toEqual({
        tenantId: 'unknown',
        eventType: 'push',
        action: null,
        deliveryId: 'delivery-1',
        repoId: '42',
        repoFullName: 'org/repo',
        installationId: null,
        entityId: 'sha-abc',
      });

      expect(queueAdd).toHaveBeenCalledTimes(1);
      expect(queueAdd).toHaveBeenCalledWith(
        'github-event',
        expect.objectContaining({
          source: 'github',
          eventType: 'push',
          deliveryId: 'delivery-1',
          idempotencyKey: 'delivery-1',
          repositoryId: 42,
          repositoryFullName: 'org/repo',
          installationId: null,
          entityId: 'sha-abc',
        }),
        { jobId: 'delivery-1' },
      );
      // repositoryId/installationId must be numbers, not the string form the
      // ingestion_events INSERT above uses (Postgres BIGINT -> pg returns string).
      const enqueuedJob = queueAdd.mock.calls[0][1];
      expect(typeof enqueuedJob.repositoryId).toBe('number');
    });

    it('extracts the PR number as entity_id for a pull_request event', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [] });

      await service.handleWebhookEvent('pull_request', 'delivery-2', {
        action: 'opened',
        pull_request: { number: 7 },
      });

      const [, , action, , , , , entityId] = query.mock.calls[1][1];
      expect(action).toBe('opened');
      expect(entityId).toBe('7');

      expect(queueAdd).toHaveBeenCalledWith(
        'github-event',
        expect.objectContaining({ eventType: 'pull_request', action: 'opened', entityId: '7' }),
        { jobId: 'delivery-2' },
      );
    });

    it('extracts the issue number as entity_id for an issue_comment event', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [] });

      await service.handleWebhookEvent('issue_comment', 'delivery-3', {
        issue: { number: 99 },
      });

      const entityId = query.mock.calls[1][1][7];
      expect(entityId).toBe('99');
    });

    it('resolves tenant_id from the installation when one is present and known', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-9' }] }); // github_installations lookup
      query.mockResolvedValueOnce({ rows: [] }); // ingestion_events insert

      await service.handleWebhookEvent('issues', 'delivery-4', {
        installation: { id: 555 },
        issue: { number: 1 },
      });

      const insertCall = query.mock.calls[2];
      expect(insertCall[1][0]).toBe('org-9');
      expect(insertCall[1][6]).toBe('555'); // installation_id column
    });

    it('falls back to "installation:<id>" as tenant_id when the installation is unrecognized', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [] }); // github_installations lookup — no match
      query.mockResolvedValueOnce({ rows: [] }); // ingestion_events insert

      await service.handleWebhookEvent('issues', 'delivery-5', {
        installation: { id: 777 },
        issue: { number: 1 },
      });

      const insertCall = query.mock.calls[2];
      expect(insertCall[1][0]).toBe('installation:777');
    });

    it('syncs installation repos and enqueues the ingestion job for an installation event', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [] }); // github_installations org_id lookup (installationId present)
      query.mockResolvedValueOnce({ rows: [] }); // ingestion_events insert
      query.mockResolvedValueOnce({ rows: [] }); // github_installations upsert (syncInstallationRepos)
      query.mockResolvedValueOnce({ rows: [{ available_repos: [] }] }); // existing available_repos lookup
      query.mockResolvedValueOnce({ rows: [] }); // github_installations available_repos update

      await service.handleWebhookEvent('installation', 'delivery-6', {
        action: 'created',
        installation: {
          id: 555,
          account: { login: 'acme', type: 'Organization' },
        },
        repositories: [{ id: 1, full_name: 'acme/repo-a' }],
      });

      expect(query).toHaveBeenCalledTimes(6);
      const updateCall = query.mock.calls[5];
      const storedRepos = JSON.parse(updateCall[1][1]);
      expect(storedRepos).toEqual([
        { githubRepoId: '1', fullName: 'acme/repo-a', installationId: '555' },
      ]);

      expect(queueAdd).toHaveBeenCalledWith(
        'github-event',
        expect.objectContaining({ eventType: 'installation', installationId: 555 }),
        { jobId: 'delivery-6' },
      );
    });

    it('propagates a queue failure, leaving the delivery claimable for redelivery', async () => {
      mockClaimSucceeds();
      query.mockResolvedValueOnce({ rows: [] }); // ingestion_events insert
      queueAdd.mockRejectedValueOnce(new Error('redis unreachable'));

      await expect(
        service.handleWebhookEvent('push', 'delivery-7', { after: 'sha-xyz' }),
      ).rejects.toThrow('redis unreachable');

      // claimDelivery + ingestion_events insert only — nothing marks this
      // delivery 'done' on apps/api's side, so a GitHub redelivery can
      // re-claim (status is still 'processing') and retry the enqueue.
      expect(query).toHaveBeenCalledTimes(2);
    });
  });

  describe('addRepository', () => {
    it('maps a conflict (23505) to ConflictException with a friendly message', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('duplicate'), { code: '23505' }),
      );

      await expect(
        service.addRepository('project-1', {
          githubRepoId: '1',
          fullName: 'org/repo',
          installationId: 'inst-1',
        }),
      ).rejects.toMatchObject({
        message: 'This repository is already connected to a project',
      });
    });

    it('maps a missing FK (23503) to NotFoundException with a friendly message', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('fk violation'), { code: '23503' }),
      );

      await expect(
        service.addRepository('missing-project', {
          githubRepoId: '1',
          fullName: 'org/repo',
          installationId: 'inst-1',
        }),
      ).rejects.toMatchObject({ message: 'Project not found' });
    });
  });

  describe('removeRepository', () => {
    it('throws NotFoundException when no repository was attached', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.removeRepository('project-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('resolves when a repository was removed', async () => {
      query.mockResolvedValueOnce({ rowCount: 1 });
      await expect(
        service.removeRepository('project-1'),
      ).resolves.toBeUndefined();
    });
  });

  describe('getCandidates', () => {
    it('excludes repos already attached to a project and de-duplicates across installations', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] }); // requireProjectOrgId
      query.mockResolvedValueOnce({
        rows: [
          {
            available_repos: [
              {
                githubRepoId: '1',
                fullName: 'org/a',
                installationId: 'inst-1',
              },
            ],
          },
          {
            available_repos: [
              {
                githubRepoId: '1',
                fullName: 'org/a',
                installationId: 'inst-1',
              },
              {
                githubRepoId: '2',
                fullName: 'org/b',
                installationId: 'inst-2',
              },
            ],
          },
        ],
      }); // installations
      query.mockResolvedValueOnce({ rows: [{ github_repo_id: '2' }] }); // already-attached repos

      const candidates = await service.getCandidates('project-1');

      expect(candidates).toEqual([
        { githubRepoId: '1', fullName: 'org/a', installationId: 'inst-1' },
      ]);
    });

    it('throws NotFoundException when the project does not exist', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.getCandidates('missing-project')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
