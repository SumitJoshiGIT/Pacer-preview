import { Module } from '@nestjs/common';
import { GithubIntegrationController } from './github-integration.controller';
import { GithubWebhookController } from './github-webhook.controller';
import { GithubService } from './github.service';

@Module({
  controllers: [GithubIntegrationController, GithubWebhookController],
  providers: [GithubService],
})
export class GithubModule {}
