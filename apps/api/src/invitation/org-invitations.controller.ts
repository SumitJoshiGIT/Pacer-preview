import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { CreateOrgInvitationDto } from './dto/create-org-invitation.dto';
import { InvitationService } from './invitation.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('orgs/:orgId/invitations')
export class OrgInvitationsController {
  constructor(private readonly invitationService: InvitationService) {}

  // Roster-adjacent info (who's invited/expired, not just who's already a
  // member) — same read permission as the member list itself.
  @RequirePermission('org:members:read')
  @Get()
  findByOrg(@Param('orgId') orgId: string) {
    return this.invitationService.findByOrg(orgId);
  }

  @RequirePermission('org:members:manage')
  @Post()
  create(@Param('orgId') orgId: string, @Body() dto: CreateOrgInvitationDto, @Req() req: AuthenticatedRequest) {
    return this.invitationService.createOrgInvitation(orgId, dto, requireUserId(req));
  }

  @RequirePermission('org:invitations:revoke')
  @Delete(':id')
  revoke(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.invitationService.revoke(id, { orgId });
  }
}
