import { Body, Controller, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { SkipTransform } from '../utils/transform.interceptor';
import { streamSynthesizeOutcome } from '../utils/sse';
import { QueryRequestDto } from './dto/query-request.dto';
import { RetrievalService } from './retrieval.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('projects/:projectId/query')
export class RetrievalController {
  constructor(private readonly retrievalService: RetrievalService) {}

  // @Sse() can't be used here — it hardcodes GET internally, and this route
  // needs a POST body (question, up to 2000 chars). Streamed by hand instead,
  // same @Res() + manual-writes approach the service's own KNOWN LIMITATION
  // comment already named as the alternative to Nest's SSE sugar.
  @RequirePermission('project:read', 'project')
  @Post()
  @SkipTransform()
  async query(@Param('projectId') projectId: string, @Body() dto: QueryRequestDto, @Res() res: Response): Promise<void> {
    // Resolved before any header is sent — a NotFoundException (no
    // repository connected) or any other upfront failure (e.g. no LLM
    // provider key configured) falls through to Nest's normal exception
    // filter and comes back as a regular JSON error response, same as every
    // other endpoint. Only a failure *after* streaming has started needs
    // the manual SSE 'error' framing below, since headers are already
    // committed by then and a normal HTTP error response is no longer
    // possible.
    const outcome = await this.retrievalService.query(dto, projectId);
    await streamSynthesizeOutcome(res, outcome);
  }
}
