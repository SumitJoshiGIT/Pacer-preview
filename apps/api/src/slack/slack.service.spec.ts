import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { SlackService } from './slack.service';
import { PG_POOL } from '../database/database.module';
import { SLACK_QUERY_QUEUE } from '../queue/queue.module';
import { SHARED_CRYPTO } from '../common/shared-crypto.provider';

function jsonResponse(body: unknown): Response {
  return { json: async () => body } as Response;
}

describe('SlackService', () => {
  let service: SlackService;
  const query = jest.fn();
  const add = jest.fn();
  const encrypt = jest.fn((v: string) => `encrypted(${v})`);
  const decrypt = jest.fn((v: string) => v.replace(/^encrypted\(|\)$/g, ''));
  const fetchMock = jest.fn();

  beforeEach(async () => {
    jest.resetAllMocks();
    encrypt.mockImplementation((v: string) => `encrypted(${v})`);
    decrypt.mockImplementation((v: string) => v.replace(/^encrypted\(|\)$/g, ''));
    global.fetch = fetchMock as unknown as typeof fetch;
    process.env.SLACK_CLIENT_ID = 'client-id';
    process.env.SLACK_CLIENT_SECRET = 'client-secret';
    process.env.SLACK_SIGNING_SECRET = 'signing-secret';
    process.env.SLACK_REDIRECT_URI = 'https://example.com/slack/oauth/callback';
    process.env.WEB_ORIGIN = 'https://web.example.com';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SlackService,
        { provide: PG_POOL, useValue: { query } },
        { provide: SLACK_QUERY_QUEUE, useValue: { add } },
        { provide: SHARED_CRYPTO, useValue: { encrypt, decrypt } },
      ],
    }).compile();

    service = module.get<SlackService>(SlackService);
  });

  describe('buildInstallUrl', () => {
    it('returns a Slack OAuth authorize URL carrying client_id/scope/state/redirect_uri', () => {
      const url = new URL(service.buildInstallUrl('project-1'));
      expect(url.origin + url.pathname).toBe('https://slack.com/oauth/v2/authorize');
      expect(url.searchParams.get('client_id')).toBe('client-id');
      expect(url.searchParams.get('redirect_uri')).toBe('https://example.com/slack/oauth/callback');
      expect(url.searchParams.get('scope')).toContain('chat:write');
      expect(url.searchParams.get('state')).toBeTruthy();
    });
  });

  describe('verifySignature', () => {
    function sign(body: string, timestamp: string): string {
      return `v0=${createHmac('sha256', 'signing-secret').update(`v0:${timestamp}:${body}`).digest('hex')}`;
    }

    it('accepts a valid, fresh signature', () => {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = Buffer.from('{"type":"event_callback"}');
      const signature = sign(body.toString('utf8'), timestamp);

      expect(service.verifySignature(body, timestamp, signature)).toBe(true);
    });

    it('rejects a missing timestamp or signature', () => {
      expect(service.verifySignature(Buffer.from('x'), undefined, 'v0=abc')).toBe(false);
      expect(service.verifySignature(Buffer.from('x'), '123', undefined)).toBe(false);
    });

    it('rejects a signature older than 5 minutes (replay protection)', () => {
      const staleTimestamp = String(Math.floor(Date.now() / 1000) - 600);
      const body = Buffer.from('x');
      const signature = sign('x', staleTimestamp);

      expect(service.verifySignature(body, staleTimestamp, signature)).toBe(false);
    });

    it('rejects a signature computed with the wrong secret', () => {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = Buffer.from('x');
      const wrongSignature = `v0=${createHmac('sha256', 'not-the-real-secret').update(`v0:${timestamp}:x`).digest('hex')}`;

      expect(service.verifySignature(body, timestamp, wrongSignature)).toBe(false);
    });
  });

  describe('handleOAuthCallback', () => {
    it('redirects to ?slack_setup=unknown when the state token is unrecognized', async () => {
      const url = await service.handleOAuthCallback('code', 'unknown-state');
      expect(url).toBe('https://web.example.com/dashboard/projects?slack_setup=unknown');
      expect(query).not.toHaveBeenCalled();
    });

    it('exchanges the code, encrypts the token, and upserts the installation on success', async () => {
      const installUrl = service.buildInstallUrl('project-1');
      const state = new URL(installUrl).searchParams.get('state')!;

      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] }); // projects lookup
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ ok: true, access_token: 'xoxb-real-token', bot_user_id: 'B123', team: { id: 'T1', name: 'Acme' } }),
      );
      query.mockResolvedValueOnce({ rows: [] }); // slack_installations upsert
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, members: [] })); // users.list (linkIdentities)

      const url = await service.handleOAuthCallback('code-1', state);

      expect(encrypt).toHaveBeenCalledWith('xoxb-real-token');
      expect(query.mock.calls[1][0]).toContain('INSERT INTO slack_installations');
      expect(query.mock.calls[1][1]).toEqual(['org-1', 'T1', 'Acme', 'B123', 'encrypted(xoxb-real-token)']);
      expect(url).toBe('https://web.example.com/dashboard/projects/project-1?slack_setup=complete');
    });

    it('redirects to ?slack_setup=failed when Slack rejects the code exchange', async () => {
      const installUrl = service.buildInstallUrl('project-1');
      const state = new URL(installUrl).searchParams.get('state')!;

      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: false }));

      const url = await service.handleOAuthCallback('bad-code', state);

      expect(url).toBe('https://web.example.com/dashboard/projects/project-1?slack_setup=failed');
    });

    it('still completes the install even when identity-link matching throws', async () => {
      const installUrl = service.buildInstallUrl('project-1');
      const state = new URL(installUrl).searchParams.get('state')!;

      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ ok: true, access_token: 'xoxb-token', bot_user_id: 'B1', team: { id: 'T1' } }),
      );
      query.mockResolvedValueOnce({ rows: [] }); // installation upsert
      fetchMock.mockRejectedValueOnce(new Error('network error')); // users.list fails

      const url = await service.handleOAuthCallback('code', state);

      expect(url).toBe('https://web.example.com/dashboard/projects/project-1?slack_setup=complete');
    });
  });

  describe('bindChannel', () => {
    it('throws NotFoundException when the project has no org', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.bindChannel('project-1', 'C1')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when the org has no Slack installation', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.bindChannel('project-1', 'C1')).rejects.toThrow(NotFoundException);
    });

    it('upserts a channel<->project binding when an installation exists', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({ rows: [{ id: 'install-1' }] });
      query.mockResolvedValueOnce({ rows: [] });

      await service.bindChannel('project-1', 'C1');

      expect(query.mock.calls[2][0]).toContain('INSERT INTO slack_channel_projects');
      expect(query.mock.calls[2][1]).toEqual(['C1', 'project-1', 'install-1']);
    });
  });

  describe('getConnection', () => {
    it('returns connected:false when the project has no org', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.getConnection('project-1')).resolves.toEqual({ connected: false });
    });

    it('returns connected:false when the org has no installation', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.getConnection('project-1')).resolves.toEqual({ connected: false });
    });

    it('returns team name and bound channel when fully connected', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({ rows: [{ team_name: 'Acme' }] });
      query.mockResolvedValueOnce({ rows: [{ channel_id: 'C1' }] });

      await expect(service.getConnection('project-1')).resolves.toEqual({
        connected: true,
        teamName: 'Acme',
        channelId: 'C1',
      });
    });
  });

  describe('handleEventCallback', () => {
    it('does nothing when event_id or team_id is missing', async () => {
      await service.handleEventCallback({});
      expect(query).not.toHaveBeenCalled();
    });

    it('does nothing when the event was already claimed (duplicate delivery)', async () => {
      query.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // claim fails — already 'done'
      await service.handleEventCallback({ event_id: 'ev-1', team_id: 'T1', event: { type: 'app_mention', text: 'hi', channel: 'C1', user: 'U1', ts: '1.1' } });
      expect(add).not.toHaveBeenCalled();
    });

    it('ignores the bot posting its own message', async () => {
      query.mockResolvedValueOnce({ rows: [{ delivery_id: 'ev-1' }], rowCount: 1 });
      await service.handleEventCallback({ event_id: 'ev-1', team_id: 'T1', event: { type: 'message', bot_id: 'B1', text: 'hi', channel: 'C1', user: 'U1', ts: '1.1' } });
      expect(add).not.toHaveBeenCalled();
    });

    it('ignores event types that are neither an app_mention nor a DM', async () => {
      query.mockResolvedValueOnce({ rows: [{ delivery_id: 'ev-1' }], rowCount: 1 });
      await service.handleEventCallback({ event_id: 'ev-1', team_id: 'T1', event: { type: 'message', channel_type: 'channel', text: 'hi', channel: 'C1', user: 'U1', ts: '1.1' } });
      expect(add).not.toHaveBeenCalled();
    });

    it('enqueues a slack-query job for an app_mention, stripping the leading mention token', async () => {
      query.mockResolvedValueOnce({ rows: [{ delivery_id: 'ev-1' }], rowCount: 1 });

      await service.handleEventCallback({
        event_id: 'ev-1',
        team_id: 'T1',
        event: { type: 'app_mention', text: '<@B123> how does auth work?', channel: 'C1', user: 'U1', ts: '1.1' },
      });

      expect(add).toHaveBeenCalledWith(
        'slack-query',
        { eventId: 'ev-1', teamId: 'T1', channelId: 'C1', userId: 'U1', question: 'how does auth work?', threadTs: '1.1' },
        { jobId: 'ev-1' },
      );
    });

    it('enqueues a slack-query job for a direct message', async () => {
      query.mockResolvedValueOnce({ rows: [{ delivery_id: 'ev-1' }], rowCount: 1 });

      await service.handleEventCallback({
        event_id: 'ev-1',
        team_id: 'T1',
        event: { type: 'message', channel_type: 'im', text: 'how does auth work?', channel: 'C1', user: 'U1', ts: '1.1' },
      });

      expect(add).toHaveBeenCalledWith(
        'slack-query',
        { eventId: 'ev-1', teamId: 'T1', channelId: 'C1', userId: 'U1', question: 'how does auth work?', threadTs: '1.1' },
        { jobId: 'ev-1' },
      );
    });
  });
});
