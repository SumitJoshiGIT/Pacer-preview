import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { GithubService } from './github.service';

// No JwtAuthGuard on this controller — both routes are called by GitHub
// itself (the setup redirect is the user's browser landing here straight
// from github.com, the webhook is server-to-server), neither carries our
// bearer token. Both paths are registered outside the /api/v1 prefix (see
// main.ts's setGlobalPrefix exclude list) to match what's already
// configured in the GitHub App's dashboard.
@Controller('github')
export class GithubWebhookController {
  constructor(private readonly githubService: GithubService) {}

  @Get('setup')
  async setup(
    @Query('installation_id') installationId: string,
    @Query('state') state: string | undefined,
    @Res() res: Response,
  ) {
    if (!installationId) {
      throw new BadRequestException('Missing installation_id');
    }
    const redirectUrl = await this.githubService.handleSetupCallback(installationId, state);
    res.redirect(redirectUrl);
  }

  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: Request,
    @Headers('x-github-event') eventType: string | undefined,
    @Headers('x-github-delivery') deliveryId: string | undefined,
    @Headers('x-hub-signature-256') signature: string | undefined,
  ) {
    if (!req.rawBody) {
      throw new BadRequestException('Missing request body');
    }
    if (!this.githubService.verifySignature(req.rawBody, signature)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    if (!eventType || !deliveryId) {
      throw new BadRequestException('Missing X-GitHub-Event or X-GitHub-Delivery header');
    }

    await this.githubService.handleWebhookEvent(eventType, deliveryId, req.body as Record<string, unknown>);
    return { received: true };
  }
}
