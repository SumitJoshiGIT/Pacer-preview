import { Module } from '@nestjs/common';
import { RetrievalController } from './retrieval.controller';
import { RetrievalService } from './retrieval.service';
import { SHARED_LLM, createSharedLlmGateway } from './shared-llm.provider';
import { LlmConfigModule } from '../llm-config/llm-config.module';

@Module({
  imports: [LlmConfigModule],
  controllers: [RetrievalController],
  providers: [RetrievalService, { provide: SHARED_LLM, useFactory: createSharedLlmGateway }],
  exports: [RetrievalService],
})
export class RetrievalModule {}
