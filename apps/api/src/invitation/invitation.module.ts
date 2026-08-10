import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { InvitationController } from './invitation.controller';
import { OrgInvitationsController } from './org-invitations.controller';
import { ProjectInvitationsController } from './project-invitations.controller';
import { InvitationService } from './invitation.service';

@Module({
  imports: [NotificationModule],
  controllers: [InvitationController, OrgInvitationsController, ProjectInvitationsController],
  providers: [InvitationService],
  exports: [InvitationService],
})
export class InvitationModule {}
