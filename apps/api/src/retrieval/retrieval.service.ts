import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { LlmConfigService } from '../llm-config/llm-config.service';
import { QueryRequestDto } from './dto/query-request.dto';
import { RetrievedContext, SynthesizeOutcome } from './interfaces/retrieval.interface';
import { SHARED_LLM, type SharedLlmGateway } from './shared-llm.provider';

/**
 * Thin NestJS wrapper: resolves projectId -> repositoryId (a 404-on-missing-
 * repo concern that's specific to this HTTP boundary, so it stays here, not
 * in the shared function), then delegates the actual pgvector search + graph
 * traversal + merge/rank to packages/shared/src/retrieval/retrieve-context.ts
 * — the same logic apps/worker's Slack-query processor calls directly (no
 * NestJS DI there), rather than duplicating it or having the worker make an
 * internal HTTP call back to this API.
 */
@Injectable()
export class RetrievalService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(SHARED_LLM) private readonly shared: SharedLlmGateway,
    private readonly llmConfigService: LlmConfigService
  ) {}

  private async requireRepositoryId(projectId: string): Promise<string> {
    const result = await this.pool.query<{ id: string }>(`SELECT id FROM repositories WHERE project_id = $1`, [
      projectId
    ]);
    if (result.rows.length === 0) {
      throw new NotFoundException('No repository connected to this project');
    }
    return result.rows[0].id;
  }

  async retrieveContext(question: string, projectId: string): Promise<RetrievedContext> {
    const repositoryId = await this.requireRepositoryId(projectId);
    return this.shared.retrieveContext(this.pool, question, repositoryId);
  }

  /**
   * The NFR-3.2 contract made concrete: on LLM failure, return the raw
   * retrieved context unsynthesized rather than failing the request. This
   * method is real (not a stub) and independently callable/testable —
   * it's what makes NFR-3.2 verifiable without retrieveContext() existing.
   *
   * projectId resolves the calling org's BYOM config (undefined when the
   * org has never configured one — falls through to the operator's env-var
   * default exactly as before this feature existed).
   */
  async synthesize(question: string, context: RetrievedContext, projectId: string): Promise<SynthesizeOutcome> {
    const config = await this.llmConfigService.resolveForProject(projectId);
    const result = await this.shared.synthesizeAnswer({ question, context: context.text }, config);

    if (!result.ok) {
      return { synthesized: false, context: context.text, citations: context.citations };
    }

    return { synthesized: true, stream: result.stream, citations: context.citations };
  }

  async query(dto: QueryRequestDto, projectId: string): Promise<SynthesizeOutcome> {
    const context = await this.retrieveContext(dto.question, projectId);
    return this.synthesize(dto.question, context, projectId);
  }
}
