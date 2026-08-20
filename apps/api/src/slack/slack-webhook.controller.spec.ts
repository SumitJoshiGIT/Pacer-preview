import type { Request, Response } from 'express';
import { SlackWebhookController } from './slack-webhook.controller';
import { SlackService } from './slack.service';

describe('SlackWebhookController', () => {
  const handleOAuthCallback = jest.fn();
  const verifySignature = jest.fn();
  const handleEventCallback = jest.fn();
  let controller: SlackWebhookController;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new SlackWebhookController({ handleOAuthCallback, verifySignature, handleEventCallback } as unknown as SlackService);
  });

  describe('oauthCallback', () => {
    it('redirects the browser to the service-resolved URL', async () => {
      handleOAuthCallback.mockResolvedValue('https://web.example.com/dashboard/projects/p1?slack_setup=complete');
      const redirect = jest.fn();
      const res = { redirect } as unknown as Response;

      await controller.oauthCallback('code-1', 'state-1', res);

      expect(handleOAuthCallback).toHaveBeenCalledWith('code-1', 'state-1');
      expect(redirect).toHaveBeenCalledWith('https://web.example.com/dashboard/projects/p1?slack_setup=complete');
    });
  });

  describe('events', () => {
    function makeRequest(body: Record<string, unknown>, rawBody: Buffer = Buffer.from('{}')): Request {
      return { rawBody, body } as unknown as Request;
    }

    it('throws BadRequestException when the raw body is missing', async () => {
      const req = { body: {} } as unknown as Request; // no rawBody property at all
      await expect(controller.events(req, '123', 'v0=abc')).rejects.toThrow('Missing request body');
    });

    it('silently acks (200) an invalid signature without processing the event', async () => {
      verifySignature.mockReturnValue(false);
      const req = makeRequest({ type: 'event_callback' });

      const result = await controller.events(req, '123', 'v0=bad');

      expect(result).toEqual({ received: true });
      expect(handleEventCallback).not.toHaveBeenCalled();
    });

    it('echoes the challenge back for url_verification', async () => {
      verifySignature.mockReturnValue(true);
      const req = makeRequest({ type: 'url_verification', challenge: 'abc123' });

      const result = await controller.events(req, '123', 'v0=good');

      expect(result).toEqual({ challenge: 'abc123' });
      expect(handleEventCallback).not.toHaveBeenCalled();
    });

    it('delegates event_callback bodies to the service', async () => {
      verifySignature.mockReturnValue(true);
      const body = { type: 'event_callback', event_id: 'ev-1', event: { type: 'app_mention' } };
      const req = makeRequest(body);

      const result = await controller.events(req, '123', 'v0=good');

      expect(handleEventCallback).toHaveBeenCalledWith(body);
      expect(result).toEqual({ received: true });
    });
  });
});
