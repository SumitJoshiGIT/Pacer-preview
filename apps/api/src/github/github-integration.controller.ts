import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AddRepositoryDto } from './dto/add-repository.dto';
import { GithubService } from './github.service';

@UseGuards(JwtAuthGuard)
@Controller('projects/:projectId')
export class GithubIntegrationController {
  constructor(private readonly githubService: GithubService) {}

  @Get('github/install-url')
  getInstallUrl(@Param('projectId') projectId: string) {
    return { url: this.githubService.buildInstallUrl(projectId) };
  }

  @Get('github/candidates')
  getCandidates(@Param('projectId') projectId: string) {
    return this.githubService.getCandidates(projectId);
  }

  @Get('github/events')
  getEvents(@Param('projectId') projectId: string, @Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : 20;
    return this.githubService.getRecentEvents(projectId, Number.isFinite(parsed) ? parsed : 20);
  }

  // Nullable, not a 404 — "no repository connected yet" is a normal, common
  // state for a project, not an error condition a caller needs to catch.
  @Get('repository')
  getRepository(@Param('projectId') projectId: string) {
    return this.githubService.getRepository(projectId);
  }

  @Post('repository')
  addRepository(@Param('projectId') projectId: string, @Body() dto: AddRepositoryDto) {
    return this.githubService.addRepository(projectId, dto);
  }

  @Delete('repository')
  removeRepository(@Param('projectId') projectId: string) {
    return this.githubService.removeRepository(projectId);
  }
}
