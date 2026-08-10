import { Injectable, NotImplementedException } from '@nestjs/common';
import { synthesizeAnswer } from '@aetherintel/shared';
import { QueryRequestDto } from './dto/query-request.dto';
import { RetrievedContext, SynthesizeOutcome } from './interfaces/retrieval.interface';

@Injectable()
export class RetrievalService {
  /**
   * pgvector similarity search + graph traversal (System Design §9), merged
   * and ranked into one citeable context blob. Genuinely out of scope for
   * this pass — see llm-integration.md §7's build order (this needs the
   * embeddings.repo_id UUID-resolution gap solved first anyway, since it
   * has to filter/join on the same repo_id the ingestion side can't
   * resolve yet).
   */
  async retrieveContext(_question: string): Promise<RetrievedContext> {
    throw new NotImplementedException();
  }

  /**
   * The NFR-3.2 contract made concrete: on LLM failure, return the raw
   * retrieved context unsynthesized rather than failing the request. This
   * method is real (not a stub) and independently callable/testable —
   * it's what makes NFR-3.2 verifiable without retrieveContext() existing.
   */
  async synthesize(question: string, context: RetrievedContext): Promise<SynthesizeOutcome> {
    const result = await synthesizeAnswer({ question, context: context.text });

    if (!result.ok) {
      return { synthesized: false, context: context.text, citations: context.citations };
    }

    return { synthesized: true, stream: result.stream, citations: context.citations };
  }

  /**
   * Composes retrieveContext() + synthesize() — this is the seam between
   * the stub and the real half of this module. Calling this today always
   * throws (retrieveContext() is unimplemented) even though synthesize()
   * itself works; once retrieval lands, only retrieveContext() changes.
   *
   * KNOWN LIMITATION (boilerplate scope): the controller below returns this
   * result as a single JSON body, which doesn't actually stream `.stream`
   * to the client — a real implementation needs SSE or a chunked response
   * (@Res() + manual writes) on the controller side. Not built here since
   * this whole path is unreachable until retrieveContext() is real anyway.
   */
  async query(dto: QueryRequestDto): Promise<SynthesizeOutcome> {
    const context = await this.retrieveContext(dto.question);
    return this.synthesize(dto.question, context);
  }
}
