import { Module } from '@nestjs/common';
import { OrgTeamsController } from './org-teams.controller';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';

@Module({
  controllers: [OrgTeamsController, TeamController],
  providers: [TeamService],
  exports: [TeamService],
})
export class TeamModule {}
