import { Global, Module } from '@nestjs/common';
import { createIngestionQueue } from './ingestion-queue';

export const INGESTION_QUEUE = Symbol('INGESTION_QUEUE');

@Global()
@Module({
  providers: [{ provide: INGESTION_QUEUE, useFactory: createIngestionQueue }],
  exports: [INGESTION_QUEUE]
})
export class QueueModule {}
