import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { CreateTeamDto } from './dto/create-team.dto';
import { TeamService } from './team.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('orgs/:orgId/teams')
export class OrgTeamsController {
  constructor(private readonly teamService: TeamService) {}

  @RequirePermission('org:teams:read')
  @Get()
  findAll(@Param('orgId') orgId: string) {
    return this.teamService.findAllForOrg(orgId);
  }

  @RequirePermission('org:teams:manage')
  @Post()
  create(@Param('orgId') orgId: string, @Body() dto: CreateTeamDto) {
    return this.teamService.create(orgId, dto);
  }
}
