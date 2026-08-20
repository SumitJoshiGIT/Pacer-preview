import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { BindChannelDto } from './dto/bind-channel.dto';
import { SlackService } from './slack.service';

// Stricter than GithubIntegrationController's bare JwtAuthGuard precedent —
// a deliberate choice: connecting/rebinding a Slack workspace is a
// higher-stakes action (it changes who can trigger LLM calls and see this
// project's discussion history from outside the app entirely) than the
// read-only project:read gate the retrieval endpoint uses, so it sits
// behind the same project:manage gate ProjectController's own mutations do.
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('projects/:projectId/slack')
export class SlackIntegrationController {
  constructor(private readonly slackService: SlackService) {}

  @RequirePermission('project:manage', 'project')
  @Get('install-url')
  getInstallUrl(@Param('projectId') projectId: string) {
    return { url: this.slackService.buildInstallUrl(projectId) };
  }

  @RequirePermission('project:manage', 'project')
  @Post('channel')
  async bindChannel(@Param('projectId') projectId: string, @Body() dto: BindChannelDto) {
    await this.slackService.bindChannel(projectId, dto.channelId);
    return { bound: true };
  }

  @RequirePermission('project:read', 'project')
  @Get()
  getConnection(@Param('projectId') projectId: string) {
    return this.slackService.getConnection(projectId);
  }
}
