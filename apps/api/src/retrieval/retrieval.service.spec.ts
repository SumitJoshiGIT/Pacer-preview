import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { RetrievalService } from './retrieval.service';
import { PG_POOL } from '../database/database.module';
import { SHARED_LLM } from './shared-llm.provider';
import { LlmConfigService } from '../llm-config/llm-config.service';

// RetrievalService gets embedTexts/synthesizeAnswer/retrieveContext via the
// SHARED_LLM DI token rather than importing @aetherintel/shared directly —
// see shared-llm.provider.ts's own comment for why (apps/api is CommonJS,
// @aetherintel/shared is pure ESM; Jest can't execute the real dynamic
// import() that bridges them without --experimental-vm-modules). Supplying
// a fake gateway below means the real factory never runs under Jest at all.
// The actual pgvector/graph-traversal/merge-rank logic now lives in
// packages/shared/src/retrieval/__tests__/retrieve-context.test.ts — this
// file only tests RetrievalService's own thin-wrapper concerns (resolving
// projectId -> repositoryId, delegating, the NFR-3.2 synthesize() contract).
const embedTexts = jest.fn();
const synthesizeAnswer = jest.fn();
const retrieveContextMock = jest.fn();
const resolveForProject = jest.fn();

describe('RetrievalService', () => {
  let service: RetrievalService;
  const query = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    embedTexts.mockReset();
    synthesizeAnswer.mockReset();
    retrieveContextMock.mockReset();
    resolveForProject.mockReset();
    resolveForProject.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RetrievalService,
        { provide: PG_POOL, useValue: { query } },
        { provide: SHARED_LLM, useValue: { embedTexts, synthesizeAnswer, retrieveContext: retrieveContextMock } },
        { provide: LlmConfigService, useValue: { resolveForProject } }
      ]
    }).compile();

    service = module.get<RetrievalService>(RetrievalService);
  });

  describe('retrieveContext', () => {
    it('throws NotFoundException when the project has no connected repository', async () => {
      query.mockResolvedValueOnce({ rows: [] }); // repositories lookup

      await expect(service.retrieveContext('how does auth work?', 'proj-1')).rejects.toThrow(NotFoundException);
      expect(retrieveContextMock).not.toHaveBeenCalled();
    });

    it('resolves projectId -> repositoryId, then delegates to the shared retrieveContext', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-1' }] }); // repositories
      retrieveContextMock.mockResolvedValue({ text: 'some context', citations: [{ id: 'e1', sourceType: 'comment' }] });

      const result = await service.retrieveContext('how does auth work?', 'proj-1');

      expect(retrieveContextMock).toHaveBeenCalledWith(expect.objectContaining({ query }), 'how does auth work?', 'repo-1');
      expect(result).toEqual({ text: 'some context', citations: [{ id: 'e1', sourceType: 'comment' }] });
    });
  });

  describe('synthesize', () => {
    it('returns the raw context unsynthesized on LLM failure (NFR-3.2)', async () => {
      synthesizeAnswer.mockResolvedValue({ ok: false, reason: 'llm_unavailable' });

      const result = await service.synthesize(
        'q',
        { text: 'raw context', citations: [{ id: 'e1', sourceType: 'comment' }] },
        'proj-1'
      );

      expect(result).toEqual({ synthesized: false, context: 'raw context', citations: [{ id: 'e1', sourceType: 'comment' }] });
    });

    it('returns the stream and citations on success', async () => {
      async function* fakeStream() {
        yield 'hello';
      }
      synthesizeAnswer.mockResolvedValue({ ok: true, stream: fakeStream() });

      const result = await service.synthesize('q', { text: 'ctx', citations: [] }, 'proj-1');

      expect(result.synthesized).toBe(true);
      expect(synthesizeAnswer).toHaveBeenCalledWith({ question: 'q', context: 'ctx' }, undefined);
    });

    it("resolves the calling project's org BYOM config and passes it to the provider dispatcher", async () => {
      async function* fakeStream() {
        yield 'hi';
      }
      const config = { provider: 'ollama' as const, baseUrl: 'http://localhost:11434' };
      resolveForProject.mockResolvedValue(config);
      synthesizeAnswer.mockResolvedValue({ ok: true, stream: fakeStream() });

      await service.synthesize('q', { text: 'ctx', citations: [] }, 'proj-1');

      expect(resolveForProject).toHaveBeenCalledWith('proj-1');
      expect(synthesizeAnswer).toHaveBeenCalledWith({ question: 'q', context: 'ctx' }, config);
    });
  });
});
