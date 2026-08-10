import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OrgRolesGuard } from '../common/authorization/org-roles.guard';
import { RequireOrgRole } from '../common/authorization/org-roles.decorator';
import { CreateProjectDto } from './dto/create-project.dto';
import { FindProjectsQueryDto } from './dto/find-projects-query.dto';
import { GrantProjectTeamDto } from './dto/grant-project-team.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpdateProjectMemberDto } from './dto/update-project-member.dto';
import { UpdateProjectTeamDto } from './dto/update-project-team.dto';
import { ProjectService } from './project.service';

@UseGuards(JwtAuthGuard, OrgRolesGuard)
@Controller('projects')
export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  @Get()
  findAll(@Query() query: FindProjectsQueryDto) {
    return this.projectService.findAll(query);
  }

  @RequireOrgRole(['admin', 'lead'], 'body')
  @Post()
  create(@Body() dto: CreateProjectDto) {
    return this.projectService.create(dto);
  }

  @Get(':projectId')
  findOne(@Param('projectId') projectId: string) {
    return this.projectService.findOne(projectId);
  }

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Patch(':projectId')
  update(@Param('projectId') projectId: string, @Body() dto: UpdateProjectDto) {
    return this.projectService.update(projectId, dto);
  }

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Delete(':projectId')
  remove(@Param('projectId') projectId: string) {
    return this.projectService.remove(projectId);
  }

  @Get(':projectId/members')
  listMembers(@Param('projectId') projectId: string) {
    return this.projectService.listMembers(projectId);
  }

  // No POST here — adding a member is InvitationController's
  // POST /projects/:projectId/invitations now (org member or not);
  // membership only follows acceptance.

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Patch(':projectId/members/:userId')
  updateMember(
    @Param('projectId') projectId: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateProjectMemberDto,
  ) {
    return this.projectService.updateMember(projectId, userId, dto);
  }

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Delete(':projectId/members/:userId')
  removeMember(@Param('projectId') projectId: string, @Param('userId') userId: string) {
    return this.projectService.removeMember(projectId, userId);
  }

  @Get(':projectId/teams')
  listTeams(@Param('projectId') projectId: string) {
    return this.projectService.listTeams(projectId);
  }

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Post(':projectId/teams')
  grantTeam(@Param('projectId') projectId: string, @Body() dto: GrantProjectTeamDto) {
    return this.projectService.grantTeam(projectId, dto);
  }

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Patch(':projectId/teams/:teamId')
  updateTeamGrant(
    @Param('projectId') projectId: string,
    @Param('teamId') teamId: string,
    @Body() dto: UpdateProjectTeamDto,
  ) {
    return this.projectService.updateTeamGrant(projectId, teamId, dto);
  }

  @RequireOrgRole(['admin', 'lead'], 'project')
  @Delete(':projectId/teams/:teamId')
  revokeTeam(@Param('projectId') projectId: string, @Param('teamId') teamId: string) {
    return this.projectService.revokeTeam(projectId, teamId);
  }
}
