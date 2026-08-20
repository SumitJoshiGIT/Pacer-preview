import { Module } from '@nestjs/common';
import { RetrievalModule } from '../retrieval/retrieval.module';
import { ConversationController } from './conversation.controller';
import { ConversationService } from './conversation.service';

@Module({
  imports: [RetrievalModule],
  controllers: [ConversationController],
  providers: [ConversationService]
})
export class ConversationModule {}
