import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OrgRolesGuard } from '../common/authorization/org-roles.guard';
import { RequireOrgRole } from '../common/authorization/org-roles.decorator';
import { AddTeamMemberDto } from './dto/add-team-member.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { TeamService } from './team.service';

@UseGuards(JwtAuthGuard, OrgRolesGuard)
@Controller('teams')
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get(':teamId')
  findOne(@Param('teamId') teamId: string) {
    return this.teamService.findOne(teamId);
  }

  @RequireOrgRole(['admin', 'lead'], 'team')
  @Patch(':teamId')
  update(@Param('teamId') teamId: string, @Body() dto: UpdateTeamDto) {
    return this.teamService.update(teamId, dto);
  }

  @RequireOrgRole(['admin', 'lead'], 'team')
  @Delete(':teamId')
  remove(@Param('teamId') teamId: string) {
    return this.teamService.remove(teamId);
  }

  @Get(':teamId/members')
  listMembers(@Param('teamId') teamId: string) {
    return this.teamService.listMembers(teamId);
  }

  @RequireOrgRole(['admin', 'lead'], 'team')
  @Post(':teamId/members')
  addMember(@Param('teamId') teamId: string, @Body() dto: AddTeamMemberDto) {
    return this.teamService.addMember(teamId, dto);
  }

  @RequireOrgRole(['admin', 'lead'], 'team')
  @Delete(':teamId/members/:userId')
  removeMember(@Param('teamId') teamId: string, @Param('userId') userId: string) {
    return this.teamService.removeMember(teamId, userId);
  }
}
