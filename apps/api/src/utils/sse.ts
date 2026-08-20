import type { Response } from 'express';
import type { RetrievalCitation } from '@aetherintel/shared';
import type { SynthesizeOutcome } from '../retrieval/interfaces/retrieval.interface';

export function writeSseEvent(res: Response, type: string, data: unknown): void {
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

export interface StreamedOutcome {
  /** True for a real (even if interrupted mid-stream) synthesis; false only for the NFR-3.2 fallback case. */
  synthesized: boolean;
  text: string;
  citations: RetrievalCitation[];
}

/**
 * Streams a RetrievalService SynthesizeOutcome to the client via the shared
 * `token`/`done`/`fallback`/`error` SSE framing, AND returns the fully
 * buffered result — used by both RetrievalController (which discards the
 * return value, stateless) and ConversationController (which persists it as
 * the assistant's message row). One streaming implementation, one wire
 * contract, so a single frontend parser handles both endpoints identically.
 */
export async function streamSynthesizeOutcome(res: Response, outcome: SynthesizeOutcome): Promise<StreamedOutcome> {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (!outcome.synthesized) {
    writeSseEvent(res, 'fallback', { context: outcome.context, citations: outcome.citations });
    res.end();
    return { synthesized: false, text: outcome.context, citations: outcome.citations };
  }

  let buffered = '';
  try {
    for await (const chunk of outcome.stream) {
      buffered += chunk;
      writeSseEvent(res, 'token', { text: chunk });
    }
    writeSseEvent(res, 'done', { citations: outcome.citations });
    return { synthesized: true, text: buffered, citations: outcome.citations };
  } catch {
    // Mid-stream provider errors aren't caught by runWithFallback (it only
    // wraps stream construction — see claude-client.ts's own KNOWN
    // LIMITATION comment). Nothing to fall back to once tokens are already
    // sent, so end the stream cleanly instead of crashing the connection.
    // Still a real (partial) synthesis, not the graceful fallback case, so
    // synthesized stays true — whatever text arrived is better than nothing.
    writeSseEvent(res, 'error', { message: 'stream interrupted' });
    return { synthesized: true, text: buffered, citations: outcome.citations };
  } finally {
    res.end();
  }
}
