import { Module } from '@nestjs/common';
import { LlmConfigController } from './llm-config.controller';
import { LlmConfigService } from './llm-config.service';
import { SHARED_CRYPTO, createSharedCryptoGateway } from '../common/shared-crypto.provider';
import { SHARED_LLM_CATALOG, createSharedLlmCatalogGateway } from './shared-llm-catalog.provider';

@Module({
  controllers: [LlmConfigController],
  providers: [
    LlmConfigService,
    { provide: SHARED_CRYPTO, useFactory: createSharedCryptoGateway },
    { provide: SHARED_LLM_CATALOG, useFactory: createSharedLlmCatalogGateway }
  ],
  exports: [LlmConfigService]
})
export class LlmConfigModule {}
