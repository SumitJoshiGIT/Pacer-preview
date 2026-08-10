import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { OrgRolesGuard } from '../common/authorization/org-roles.guard';
import { RequireOrgRole } from '../common/authorization/org-roles.decorator';
import { CreateOrgInvitationDto } from './dto/create-org-invitation.dto';
import { InvitationService } from './invitation.service';

@UseGuards(JwtAuthGuard, OrgRolesGuard)
@Controller('orgs/:orgId/invitations')
export class OrgInvitationsController {
  constructor(private readonly invitationService: InvitationService) {}

  @RequireOrgRole(['admin', 'lead'])
  @Post()
  create(@Param('orgId') orgId: string, @Body() dto: CreateOrgInvitationDto, @Req() req: AuthenticatedRequest) {
    return this.invitationService.createOrgInvitation(orgId, dto, requireUserId(req));
  }
}
