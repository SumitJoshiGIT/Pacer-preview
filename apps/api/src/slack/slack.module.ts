import { Module } from '@nestjs/common';
import { SlackIntegrationController } from './slack-integration.controller';
import { SlackWebhookController } from './slack-webhook.controller';
import { SlackService } from './slack.service';
import { SHARED_CRYPTO, createSharedCryptoGateway } from '../common/shared-crypto.provider';

@Module({
  controllers: [SlackIntegrationController, SlackWebhookController],
  providers: [SlackService, { provide: SHARED_CRYPTO, useFactory: createSharedCryptoGateway }]
})
export class SlackModule {}
