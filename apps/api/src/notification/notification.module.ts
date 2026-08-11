import { Module } from '@nestjs/common';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { NotificationStreamService } from './notification-stream.service';
import { DomainEventsStreamService } from './domain-events-stream.service';

@Module({
  controllers: [NotificationController],
  providers: [NotificationService, NotificationStreamService, DomainEventsStreamService],
  exports: [NotificationService],
})
export class NotificationModule {}
