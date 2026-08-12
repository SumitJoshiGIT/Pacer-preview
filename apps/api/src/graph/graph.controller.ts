import { BadRequestException, Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GraphService } from './graph.service';

@UseGuards(JwtAuthGuard)
@Controller('projects/:projectId/graph')
export class GraphController {
  constructor(private readonly graphService: GraphService) {}

  // Nullable, not a 404 — "no commit_trees rows yet" (repo connected but no
  // push processed) is a normal, common state, same reasoning as
  // GithubIntegrationController's getRepository.
  @Get('tree')
  getTree(@Param('projectId') projectId: string) {
    return this.graphService.getFileTree(projectId);
  }

  @Get('files/history')
  getFileHistory(@Param('projectId') projectId: string, @Query('path') path: string) {
    if (!path) {
      throw new BadRequestException('Missing path query parameter');
    }
    return this.graphService.getFileHistory(projectId, path);
  }

  // Nullable, not a 404 — same reasoning as getTree above.
  @Get('ownership')
  getOwnership(@Param('projectId') projectId: string) {
    return this.graphService.getOwnership(projectId);
  }

  @Get('impact')
  getImpact(@Param('projectId') projectId: string) {
    return this.graphService.getImpact(projectId);
  }

  @Get('discussions')
  getDiscussions(@Param('projectId') projectId: string, @Query('path') path: string) {
    if (!path) {
      throw new BadRequestException('Missing path query parameter');
    }
    return this.graphService.getDiscussions(projectId, path);
  }

  // Nullable, not a 404 — same reasoning as getTree above.
  @Get('canvas')
  getGraph(@Param('projectId') projectId: string) {
    return this.graphService.getGraph(projectId);
  }
}
