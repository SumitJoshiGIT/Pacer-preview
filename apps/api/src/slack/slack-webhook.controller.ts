import { BadRequestException, Controller, Get, HttpCode, Headers, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SlackService } from './slack.service';

// No JwtAuthGuard on either route — both are called by Slack itself (the
// OAuth callback is the user's browser landing here straight from
// slack.com, the events webhook is server-to-server), neither carries our
// bearer token. Both registered outside the /api/v1 prefix (see main.ts),
// same reasoning as GithubWebhookController.
@Controller('slack')
export class SlackWebhookController {
  constructor(private readonly slackService: SlackService) {}

  @Get('oauth/callback')
  async oauthCallback(@Query('code') code: string | undefined, @Query('state') state: string | undefined, @Res() res: Response) {
    const redirectUrl = await this.slackService.handleOAuthCallback(code, state);
    res.redirect(redirectUrl);
  }

  @Post('events')
  @HttpCode(200)
  async events(@Req() req: Request, @Headers('x-slack-request-timestamp') timestamp: string | undefined, @Headers('x-slack-signature') signature: string | undefined) {
    if (!req.rawBody) {
      throw new BadRequestException('Missing request body');
    }
    if (!this.slackService.verifySignature(req.rawBody, timestamp, signature)) {
      // 200, not 401 — an invalid signature still needs a fast ack per
      // Slack's docs (a non-2xx response makes Slack retry aggressively),
      // the request is just silently dropped rather than acted on.
      return { received: true };
    }

    const body = req.body as Record<string, unknown>;

    if (body.type === 'url_verification') {
      // Slack's required one-time dashboard verification step — echoes the
      // challenge back so the Event Subscriptions Request URL can be saved.
      return { challenge: body.challenge };
    }

    if (body.type === 'event_callback') {
      await this.slackService.handleEventCallback(body);
    }

    return { received: true };
  }
}
