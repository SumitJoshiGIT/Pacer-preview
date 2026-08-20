import { Module } from '@nestjs/common';
import { GraphController } from './graph.controller';
import { GraphService } from './graph.service';
import { SHARED_OWNERSHIP, createSharedOwnershipGateway } from './shared-ownership.provider';

@Module({
  controllers: [GraphController],
  providers: [GraphService, { provide: SHARED_OWNERSHIP, useFactory: createSharedOwnershipGateway }],
})
export class GraphModule {}
