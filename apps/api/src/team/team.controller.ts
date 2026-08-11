import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { AddTeamMemberDto } from './dto/add-team-member.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { TeamService } from './team.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('teams')
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @RequirePermission('team:read', 'team')
  @Get(':teamId')
  findOne(@Param('teamId') teamId: string) {
    return this.teamService.findOne(teamId);
  }

  @RequirePermission('team:manage', 'team')
  @Patch(':teamId')
  update(@Param('teamId') teamId: string, @Body() dto: UpdateTeamDto) {
    return this.teamService.update(teamId, dto);
  }

  @RequirePermission('team:manage', 'team')
  @Delete(':teamId')
  remove(@Param('teamId') teamId: string) {
    return this.teamService.remove(teamId);
  }

  @RequirePermission('team:members:read', 'team')
  @Get(':teamId/members')
  listMembers(@Param('teamId') teamId: string) {
    return this.teamService.listMembers(teamId);
  }

  @RequirePermission('team:members:manage', 'team')
  @Post(':teamId/members')
  addMember(@Param('teamId') teamId: string, @Body() dto: AddTeamMemberDto) {
    return this.teamService.addMember(teamId, dto);
  }

  @RequirePermission('team:members:manage', 'team')
  @Delete(':teamId/members/:userId')
  removeMember(@Param('teamId') teamId: string, @Param('userId') userId: string) {
    return this.teamService.removeMember(teamId, userId);
  }
}
