import { Controller, Get, Req, UseGuards } from '@nestjs/common';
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
}
