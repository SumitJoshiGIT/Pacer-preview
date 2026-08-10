import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { OrgRolesGuard } from '../common/authorization/org-roles.guard';
import { RequireOrgRole } from '../common/authorization/org-roles.decorator';
import { CreateProjectInvitationDto } from './dto/create-project-invitation.dto';
import { InvitationService } from './invitation.service';

@UseGuards(JwtAuthGuard, OrgRolesGuard)
@Controller('projects/:projectId/invitations')
export class ProjectInvitationsController {
  constructor(private readonly invitationService: InvitationService) {}

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Post()
  create(
    @Param('projectId') projectId: string,
    @Body() dto: CreateProjectInvitationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.invitationService.createProjectInvitation(projectId, dto, requireUserId(req));
  }
}
