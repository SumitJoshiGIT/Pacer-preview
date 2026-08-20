import { Global, Module } from '@nestjs/common';
import { createIngestionQueue } from './ingestion-queue';
import { createSlackQueryQueue } from './slack-query-queue';

export const INGESTION_QUEUE = Symbol('INGESTION_QUEUE');
export const SLACK_QUERY_QUEUE = Symbol('SLACK_QUERY_QUEUE');

@Global()
@Module({
  providers: [
    { provide: INGESTION_QUEUE, useFactory: createIngestionQueue },
    { provide: SLACK_QUERY_QUEUE, useFactory: createSlackQueryQueue }
  ],
  exports: [INGESTION_QUEUE, SLACK_QUERY_QUEUE]
})
export class QueueModule {}
