// jwt-auth.guard.ts (imported for requireUserId/AuthenticatedRequest) pulls
// in better-auth.instance.ts, which imports the `better-auth` package —
// ESM-only, unparseable by Jest's default CJS transform. Same fix as
// retrieval.controller.spec.ts / permissions.guard.spec.ts.
jest.mock('../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks',
}));

import type { Response } from 'express';
import { ConversationController } from './conversation.controller';
import { ConversationService } from './conversation.service';
import { RetrievalService } from '../retrieval/retrieval.service';

function makeFakeResponse() {
  const writes: string[] = [];
  const res = {
    setHeader: jest.fn(),
    flushHeaders: jest.fn(),
    write: jest.fn((chunk: string) => {
      writes.push(chunk);
      return true;
    }),
    end: jest.fn(),
  } as unknown as Response;
  return { res, writes };
}

function makeRequest(userId: string) {
  return { user: { sub: userId } } as never;
}

describe('ConversationController', () => {
  const listForProject = jest.fn();
  const create = jest.fn();
  const getDetail = jest.fn();
  const remove = jest.fn();
  const prepareTurn = jest.fn();
  const recordAssistantReply = jest.fn();
  const synthesize = jest.fn();
  let controller: ConversationController;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new ConversationController(
      { listForProject, create, getDetail, remove, prepareTurn, recordAssistantReply } as unknown as ConversationService,
      { synthesize } as unknown as RetrievalService,
    );
  });

  it('findAll scopes the list to the caller', async () => {
    listForProject.mockResolvedValue([]);
    await controller.findAll('proj-1', makeRequest('user-1'));
    expect(listForProject).toHaveBeenCalledWith('proj-1', 'user-1');
  });

  it('create scopes the new conversation to the caller', async () => {
    create.mockResolvedValue({ id: 'c1' });
    await controller.create('proj-1', makeRequest('user-1'));
    expect(create).toHaveBeenCalledWith('proj-1', 'user-1');
  });

  it('getDetail scopes the lookup to the caller', async () => {
    getDetail.mockResolvedValue({ id: 'c1', messages: [] });
    await controller.getDetail('c1', makeRequest('user-1'));
    expect(getDetail).toHaveBeenCalledWith('c1', 'user-1');
  });

  it('remove scopes deletion to the caller and returns { deleted: true }', async () => {
    remove.mockResolvedValue(undefined);
    await expect(controller.remove('c1', makeRequest('user-1'))).resolves.toEqual({ deleted: true });
    expect(remove).toHaveBeenCalledWith('c1', 'user-1');
  });

  describe('postMessage', () => {
    it('prepares the turn, synthesizes with the history-augmented question, streams, and persists the reply', async () => {
      prepareTurn.mockResolvedValue({
        retrievedContext: { text: 'ctx', citations: [{ id: 'e1', sourceType: 'comment' }] },
        historyAugmentedQuestion: 'Previous conversation:\n...\n\nUser: latest question',
      });
      async function* stream() {
        yield 'answer';
      }
      synthesize.mockResolvedValue({ synthesized: true, stream: stream(), citations: [{ id: 'e1', sourceType: 'comment' }] });
      recordAssistantReply.mockResolvedValue(undefined);
      const { res, writes } = makeFakeResponse();

      await controller.postMessage('proj-1', 'c1', { content: 'latest question' }, makeRequest('user-1'), res);

      expect(prepareTurn).toHaveBeenCalledWith('c1', 'proj-1', 'user-1', 'latest question');
      expect(synthesize).toHaveBeenCalledWith('Previous conversation:\n...\n\nUser: latest question', { text: 'ctx', citations: [{ id: 'e1', sourceType: 'comment' }] }, 'proj-1');
      expect(writes.some((w) => w.startsWith('event: token'))).toBe(true);
      expect(writes.some((w) => w.startsWith('event: done'))).toBe(true);
      expect(recordAssistantReply).toHaveBeenCalledWith('c1', 'answer', [{ id: 'e1', sourceType: 'comment' }], true);
    });

    it('persists the fallback context when synthesis is unavailable (NFR-3.2)', async () => {
      prepareTurn.mockResolvedValue({
        retrievedContext: { text: 'raw context', citations: [] },
        historyAugmentedQuestion: 'question',
      });
      synthesize.mockResolvedValue({ synthesized: false, context: 'raw context', citations: [] });
      const { res, writes } = makeFakeResponse();

      await controller.postMessage('proj-1', 'c1', { content: 'question' }, makeRequest('user-1'), res);

      expect(writes.some((w) => w.startsWith('event: fallback'))).toBe(true);
      expect(recordAssistantReply).toHaveBeenCalledWith('c1', 'raw context', [], false);
    });
  });
});
