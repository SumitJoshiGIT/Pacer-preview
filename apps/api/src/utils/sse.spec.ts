import type { Response } from 'express';
import { streamSynthesizeOutcome } from './sse';
import type { SynthesizeOutcome } from '../retrieval/interfaces/retrieval.interface';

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
    end: jest.fn(),
  } as unknown as Response;
  return { res, writes, headers };
}

describe('streamSynthesizeOutcome', () => {
  it('sets SSE headers before writing any events', async () => {
    const { res, headers } = makeFakeResponse();
    await streamSynthesizeOutcome(res, { synthesized: false, context: '', citations: [] });

    expect(headers['Content-Type']).toBe('text/event-stream');
    expect(res.flushHeaders).toHaveBeenCalled();
  });

  it('writes a single fallback event and returns synthesized:false with the raw context', async () => {
    const { res, writes } = makeFakeResponse();
    const outcome: SynthesizeOutcome = {
      synthesized: false,
      context: 'raw context',
      citations: [{ id: 'e1', sourceType: 'comment' }],
    };

    const result = await streamSynthesizeOutcome(res, outcome);

    expect(writes).toHaveLength(1);
    expect(writes[0]).toBe(
      `event: fallback\ndata: ${JSON.stringify({ context: 'raw context', citations: [{ id: 'e1', sourceType: 'comment' }] })}\n\n`,
    );
    expect(result).toEqual({ synthesized: false, text: 'raw context', citations: [{ id: 'e1', sourceType: 'comment' }] });
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it('streams token events, ends with done, and returns the full buffered text', async () => {
    async function* stream() {
      yield 'Hello';
      yield ' world';
    }
    const { res, writes } = makeFakeResponse();
    const outcome: SynthesizeOutcome = { synthesized: true, stream: stream(), citations: [{ id: 'e1', sourceType: 'pr' }] };

    const result = await streamSynthesizeOutcome(res, outcome);

    expect(writes).toEqual([
      `event: token\ndata: ${JSON.stringify({ text: 'Hello' })}\n\n`,
      `event: token\ndata: ${JSON.stringify({ text: ' world' })}\n\n`,
      `event: done\ndata: ${JSON.stringify({ citations: [{ id: 'e1', sourceType: 'pr' }] })}\n\n`,
    ]);
    expect(result).toEqual({ synthesized: true, text: 'Hello world', citations: [{ id: 'e1', sourceType: 'pr' }] });
  });

  it('writes an error event but still returns the partial buffered text as a real (interrupted) synthesis', async () => {
    async function* failingStream(): AsyncGenerator<string> {
      yield 'partial';
      throw new Error('mid-stream failure');
    }
    const { res, writes } = makeFakeResponse();
    const outcome: SynthesizeOutcome = { synthesized: true, stream: failingStream(), citations: [] };

    const result = await streamSynthesizeOutcome(res, outcome);

    expect(writes[0]).toBe(`event: token\ndata: ${JSON.stringify({ text: 'partial' })}\n\n`);
    expect(writes[1]).toBe(`event: error\ndata: ${JSON.stringify({ message: 'stream interrupted' })}\n\n`);
    expect(result).toEqual({ synthesized: true, text: 'partial', citations: [] });
    expect(res.end).toHaveBeenCalledTimes(1);
  });
});
