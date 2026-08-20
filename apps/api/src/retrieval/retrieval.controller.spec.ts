import type { Response } from 'express';

// jwt-auth.guard.ts (imported by retrieval.controller.ts for JwtAuthGuard)
// imports better-auth.instance.ts, which imports the `better-auth` package —
// ESM-only, unparseable by Jest's default CJS transform. Same fix as
// permissions.guard.spec.ts and org-roles.guard.spec.ts.
jest.mock('../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks'
}));

import { RetrievalController } from './retrieval.controller';
import { RetrievalService } from './retrieval.service';

function makeFakeResponse() {
  const writes: string[] = [];
  const headers: Record<string, string> = {};
  const res = {
    setHeader: jest.fn((key: string, value: string) => {
      headers[key] = value;
    }),
    flushHeaders: jest.fn(),
    write: jest.fn((chunk: string) => {
      writes.push(chunk);
      return true;
    }),
    end: jest.fn()
  } as unknown as Response;
  return { res, writes, headers };
}

describe('RetrievalController', () => {
  const query = jest.fn();
  let controller: RetrievalController;

  beforeEach(() => {
    query.mockReset();
    controller = new RetrievalController({ query } as unknown as RetrievalService);
  });

  it('sets SSE headers before writing any events', async () => {
    query.mockResolvedValue({ synthesized: false, context: '', citations: [] });
    const { res, headers } = makeFakeResponse();

    await controller.query('proj-1', { question: 'q' }, res);

    expect(headers['Content-Type']).toBe('text/event-stream');
    expect(headers['Cache-Control']).toBe('no-cache');
    expect(res.flushHeaders).toHaveBeenCalled();
  });

  it('writes a single fallback event and ends the stream when synthesis failed (NFR-3.2)', async () => {
    query.mockResolvedValue({
      synthesized: false,
      context: 'raw context',
      citations: [{ id: 'emb-1', sourceType: 'comment' }]
    });
    const { res, writes } = makeFakeResponse();

    await controller.query('proj-1', { question: 'q' }, res);

    expect(writes).toHaveLength(1);
    expect(writes[0]).toBe(
      `event: fallback\ndata: ${JSON.stringify({ context: 'raw context', citations: [{ id: 'emb-1', sourceType: 'comment' }] })}\n\n`
    );
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it('streams a token event per chunk, then one done event with citations', async () => {
    async function* fakeStream() {
      yield 'Hello';
      yield ' world';
    }
    query.mockResolvedValue({ synthesized: true, stream: fakeStream(), citations: [{ id: 'emb-1', sourceType: 'pr' }] });
    const { res, writes } = makeFakeResponse();

    await controller.query('proj-1', { question: 'q' }, res);

    expect(writes).toEqual([
      `event: token\ndata: ${JSON.stringify({ text: 'Hello' })}\n\n`,
      `event: token\ndata: ${JSON.stringify({ text: ' world' })}\n\n`,
      `event: done\ndata: ${JSON.stringify({ citations: [{ id: 'emb-1', sourceType: 'pr' }] })}\n\n`
    ]);
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it('writes an error event and still ends the stream when the provider fails mid-stream', async () => {
    async function* failingStream(): AsyncGenerator<string> {
      yield 'partial';
      throw new Error('mid-stream provider failure');
    }
    query.mockResolvedValue({ synthesized: true, stream: failingStream(), citations: [] });
    const { res, writes } = makeFakeResponse();

    await controller.query('proj-1', { question: 'q' }, res);

    expect(writes[0]).toBe(`event: token\ndata: ${JSON.stringify({ text: 'partial' })}\n\n`);
    expect(writes[1]).toBe(`event: error\ndata: ${JSON.stringify({ message: 'stream interrupted' })}\n\n`);
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it('passes the projectId and dto through to the service', async () => {
    query.mockResolvedValue({ synthesized: false, context: '', citations: [] });
    const { res } = makeFakeResponse();

    await controller.query('proj-42', { question: 'how does auth work?' }, res);

    expect(query).toHaveBeenCalledWith({ question: 'how does auth work?' }, 'proj-42');
  });
});
