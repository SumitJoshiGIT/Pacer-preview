import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { CreateProjectInvitationDto } from './dto/create-project-invitation.dto';
import { InvitationService } from './invitation.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('projects/:projectId/invitations')
export class ProjectInvitationsController {
  constructor(private readonly invitationService: InvitationService) {}

  // Roster-adjacent info, same read permission as the member list itself.
  @RequirePermission('project:members:read', 'project')
  @Get()
  findByProject(@Param('projectId') projectId: string) {
    return this.invitationService.findByProject(projectId);
  }

  @RequirePermission('project:members:manage', 'project')
  @Post()
  create(
    @Param('projectId') projectId: string,
    @Body() dto: CreateProjectInvitationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.invitationService.createProjectInvitation(projectId, dto, requireUserId(req));
  }

  @RequirePermission('project:invitations:revoke', 'project')
  @Delete(':id')
  revoke(@Param('projectId') projectId: string, @Param('id') id: string) {
    return this.invitationService.revoke(id, { projectId });
  }
}
