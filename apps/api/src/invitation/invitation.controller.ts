import { Controller, Param, Post, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { InvitationService } from './invitation.service';

// Caller-scoped (mine), unlike org/project-invitations.controller.ts's
// nested POST — no org-role check needed here, only "is this yours".
@UseGuards(JwtAuthGuard)
@Controller('invitations')
export class InvitationController {
  constructor(private readonly invitationService: InvitationService) {}

  @Get()
  findMine(@Req() req: AuthenticatedRequest) {
    return this.invitationService.findMine(requireUserId(req));
  }

  @Post(':id/accept')
  accept(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.invitationService.accept(id, requireUserId(req));
  }

  @Post(':id/decline')
  decline(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.invitationService.decline(id, requireUserId(req));
  }
}
