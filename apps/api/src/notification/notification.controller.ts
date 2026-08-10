import { Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, requireUserId } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { NotificationService } from './notification.service';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.notificationService.findAll(requireUserId(req));
  }

  @Get('unread-count')
  async unreadCount(@Req() req: AuthenticatedRequest) {
    return { count: await this.notificationService.unreadCount(requireUserId(req)) };
  }

  @Patch(':id/read')
  markRead(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.notificationService.markRead(id, requireUserId(req));
  }
}
