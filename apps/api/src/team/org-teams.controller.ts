import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OrgRolesGuard } from '../common/authorization/org-roles.guard';
import { RequireOrgRole } from '../common/authorization/org-roles.decorator';
import { CreateTeamDto } from './dto/create-team.dto';
import { TeamService } from './team.service';

@UseGuards(JwtAuthGuard, OrgRolesGuard)
@Controller('orgs/:orgId/teams')
export class OrgTeamsController {
  constructor(private readonly teamService: TeamService) {}

  @Get()
  findAll(@Param('orgId') orgId: string) {
    return this.teamService.findAllForOrg(orgId);
  }

  @RequireOrgRole(['admin', 'lead'])
  @Post()
  create(@Param('orgId') orgId: string, @Body() dto: CreateTeamDto) {
    return this.teamService.create(orgId, dto);
  }
}
