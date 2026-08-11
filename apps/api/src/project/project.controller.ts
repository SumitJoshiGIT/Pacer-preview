import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { RoleService } from '../role/role.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { FindProjectsQueryDto } from './dto/find-projects-query.dto';
import { GrantProjectTeamDto } from './dto/grant-project-team.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpdateProjectMemberDto } from './dto/update-project-member.dto';
import { UpdateProjectTeamDto } from './dto/update-project-team.dto';
import { ProjectService } from './project.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('projects')
export class ProjectController {
  constructor(
    private readonly projectService: ProjectService,
    private readonly roleService: RoleService,
  ) {}

  @Get()
  findAll(@Query() query: FindProjectsQueryDto) {
    return this.projectService.findAll(query);
  }

  @RequirePermission('project:create', 'body')
  @Post()
  create(@Body() dto: CreateProjectDto, @Req() req: AuthenticatedRequest) {
    return this.projectService.create(dto, requireUserId(req));
  }

  @RequirePermission('project:read', 'project')
  @Get(':projectId')
  findOne(@Param('projectId') projectId: string) {
    return this.projectService.findOne(projectId);
  }

  @RequirePermission('project:manage', 'project')
  @Patch(':projectId')
  update(@Param('projectId') projectId: string, @Body() dto: UpdateProjectDto) {
    return this.projectService.update(projectId, dto);
  }

  @RequirePermission('project:manage', 'project')
  @Delete(':projectId')
  remove(@Param('projectId') projectId: string) {
    return this.projectService.remove(projectId);
  }

  // No @RequirePermission — this reports the caller's *own* effective
  // permission set for this project (RoleService.getEffectivePermissions,
  // the same resolver PermissionsGuard itself calls), so the frontend can
  // show/hide actions it already knows it would get a 403 from. Anyone
  // authenticated can ask; the answer is just their own capabilities, which
  // may legitimately be an empty set. findOne() still 404s for an unknown
  // project, matching every other :projectId route's behavior.
  @Get(':projectId/permissions')
  async myPermissions(@Param('projectId') projectId: string, @Req() req: AuthenticatedRequest) {
    const project = await this.projectService.findOne(projectId);
    const permissions = await this.roleService.getEffectivePermissions(requireUserId(req), {
      orgId: project.orgId,
      projectId,
    });
    return Array.from(permissions).sort();
  }

  // Self-service: a member removing themselves. Deliberately not gated by
  // project:members:manage like removeMember below — that permission
  // controls managing *other people's* membership, not your own choice to
  // leave. ProjectService.leave 404s if the caller has no direct
  // project_members row to begin with (e.g. their access is entirely
  // team-granted, which isn't something you "leave" at the project level).
  @Post(':projectId/leave')
  leave(@Param('projectId') projectId: string, @Req() req: AuthenticatedRequest) {
    return this.projectService.leave(projectId, requireUserId(req));
  }

  @RequirePermission('project:members:read', 'project')
  @Get(':projectId/members')
  listMembers(@Param('projectId') projectId: string) {
    return this.projectService.listMembers(projectId);
  }

  // No POST here — adding a member is InvitationController's
  // POST /projects/:projectId/invitations now (org member or not);
  // membership only follows acceptance.

  @RequirePermission('project:members:manage', 'project')
  @Patch(':projectId/members/:userId')
  updateMember(
    @Param('projectId') projectId: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateProjectMemberDto,
  ) {
    return this.projectService.updateMember(projectId, userId, dto);
  }

  @RequirePermission('project:members:manage', 'project')
  @Delete(':projectId/members/:userId')
  removeMember(@Param('projectId') projectId: string, @Param('userId') userId: string) {
    return this.projectService.removeMember(projectId, userId);
  }

  @RequirePermission('project:teams:read', 'project')
  @Get(':projectId/teams')
  listTeams(@Param('projectId') projectId: string) {
    return this.projectService.listTeams(projectId);
  }

  // Resolved people behind those grants (project_teams x team_members),
  // for the Members panel to merge in — see ProjectService.listTeamGrantedMembers.
  @RequirePermission('project:teams:read', 'project')
  @Get(':projectId/team-members')
  listTeamGrantedMembers(@Param('projectId') projectId: string) {
    return this.projectService.listTeamGrantedMembers(projectId);
  }

  @RequirePermission('project:teams:manage', 'project')
  @Post(':projectId/teams')
  grantTeam(@Param('projectId') projectId: string, @Body() dto: GrantProjectTeamDto) {
    return this.projectService.grantTeam(projectId, dto);
  }

  @RequirePermission('project:teams:manage', 'project')
  @Patch(':projectId/teams/:teamId')
  updateTeamGrant(
    @Param('projectId') projectId: string,
    @Param('teamId') teamId: string,
    @Body() dto: UpdateProjectTeamDto,
  ) {
    return this.projectService.updateTeamGrant(projectId, teamId, dto);
  }

  @RequirePermission('project:teams:manage', 'project')
  @Delete(':projectId/teams/:teamId')
  revokeTeam(@Param('projectId') projectId: string, @Param('teamId') teamId: string) {
    return this.projectService.revokeTeam(projectId, teamId);
  }
}
