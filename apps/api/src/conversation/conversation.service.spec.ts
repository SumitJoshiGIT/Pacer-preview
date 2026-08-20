import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { PG_POOL } from '../database/database.module';
import { RetrievalService } from '../retrieval/retrieval.service';

describe('ConversationService', () => {
  let service: ConversationService;
  const query = jest.fn();
  const retrieveContext = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    retrieveContext.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConversationService,
        { provide: PG_POOL, useValue: { query } },
        { provide: RetrievalService, useValue: { retrieveContext } },
      ],
    }).compile();

    service = module.get<ConversationService>(ConversationService);
  });

  describe('listForProject', () => {
    it('lists conversations scoped to both project and user', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 'c1', title: 'New conversation', created_at: 't1', updated_at: 't1' }],
      });

      const result = await service.listForProject('proj-1', 'user-1');

      expect(result).toEqual([{ id: 'c1', title: 'New conversation', createdAt: 't1', updatedAt: 't1' }]);
      expect(query.mock.calls[0][1]).toEqual(['proj-1', 'user-1']);
    });
  });

  describe('create', () => {
    it('inserts a conversation owned by the caller', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 'c1', title: 'New conversation', created_at: 't1', updated_at: 't1' }],
      });

      const result = await service.create('proj-1', 'user-1');

      expect(result).toEqual({ id: 'c1', title: 'New conversation', createdAt: 't1', updatedAt: 't1' });
      expect(query.mock.calls[0][1]).toEqual(['proj-1', 'user-1']);
    });
  });

  describe('getDetail', () => {
    it('throws NotFoundException when the conversation is missing or not owned by the caller', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.getDetail('c1', 'user-1')).rejects.toThrow(NotFoundException);
    });

    it('returns the conversation with its messages', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'c1', title: 'Auth question', created_at: 't1', updated_at: 't2' }] });
      query.mockResolvedValueOnce({
        rows: [
          { id: 'm1', role: 'user', content: 'how does auth work?', citations: [], synthesized: true, created_at: 't1' },
          {
            id: 'm2',
            role: 'assistant',
            content: 'it works like this',
            citations: [{ id: 'e1', sourceType: 'comment' }],
            synthesized: true,
            created_at: 't2',
          },
        ],
      });

      const result = await service.getDetail('c1', 'user-1');

      expect(result.title).toBe('Auth question');
      expect(result.messages).toHaveLength(2);
      expect(result.messages[1].citations).toEqual([{ id: 'e1', sourceType: 'comment' }]);
    });
  });

  describe('remove', () => {
    it('throws NotFoundException instead of deleting when not owned', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.remove('c1', 'user-1')).rejects.toThrow(NotFoundException);
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('deletes when owned', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'c1', title: 't', created_at: 't', updated_at: 't' }] });
      query.mockResolvedValueOnce({ rows: [] });

      await service.remove('c1', 'user-1');

      expect(query.mock.calls[1][0]).toContain('DELETE FROM conversations');
    });
  });

  describe('prepareTurn', () => {
    it('throws NotFoundException when the conversation is not owned by the caller', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.prepareTurn('c1', 'proj-1', 'user-1', 'hello')).rejects.toThrow(NotFoundException);
      expect(retrieveContext).not.toHaveBeenCalled();
    });

    it('embeds/searches using only the raw new message, not history', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'c1', title: 't', created_at: 't', updated_at: 't' }] }); // ownership check
      query.mockResolvedValueOnce({ rows: [] }); // history (empty)
      query.mockResolvedValueOnce({ rows: [] }); // insert user message
      retrieveContext.mockResolvedValue({ text: 'ctx', citations: [] });

      await service.prepareTurn('c1', 'proj-1', 'user-1', 'how does auth work?');

      expect(retrieveContext).toHaveBeenCalledWith('how does auth work?', 'proj-1');
    });

    it('returns the raw question unchanged when there is no history yet', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'c1', title: 't', created_at: 't', updated_at: 't' }] });
      query.mockResolvedValueOnce({ rows: [] });
      query.mockResolvedValueOnce({ rows: [] });
      retrieveContext.mockResolvedValue({ text: 'ctx', citations: [] });

      const result = await service.prepareTurn('c1', 'proj-1', 'user-1', 'first question');

      expect(result.historyAugmentedQuestion).toBe('first question');
    });

    it('folds prior turns into the question, oldest-first chronological order', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'c1', title: 't', created_at: 't', updated_at: 't' }] });
      // history query returns newest-first (ORDER BY created_at DESC) — service must reverse it
      query.mockResolvedValueOnce({
        rows: [
          { role: 'assistant', content: 'second answer' },
          { role: 'user', content: 'second question' },
          { role: 'assistant', content: 'first answer' },
          { role: 'user', content: 'first question' },
        ],
      });
      query.mockResolvedValueOnce({ rows: [] });
      retrieveContext.mockResolvedValue({ text: 'ctx', citations: [] });

      const result = await service.prepareTurn('c1', 'proj-1', 'user-1', 'third question');

      expect(result.historyAugmentedQuestion).toBe(
        'Previous conversation:\n' +
          'User: first question\n' +
          'Assistant: first answer\n' +
          'User: second question\n' +
          'Assistant: second answer\n\n' +
          'User: third question',
      );
    });

    it('persists the user message before returning', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'c1', title: 't', created_at: 't', updated_at: 't' }] });
      query.mockResolvedValueOnce({ rows: [] });
      query.mockResolvedValueOnce({ rows: [] });
      retrieveContext.mockResolvedValue({ text: 'ctx', citations: [] });

      await service.prepareTurn('c1', 'proj-1', 'user-1', 'hello');

      const insertCall = query.mock.calls[2];
      expect(insertCall[0]).toContain("INSERT INTO conversation_messages");
      expect(insertCall[0]).toContain("'user'");
      expect(insertCall[1]).toEqual(['c1', 'hello']);
    });
  });

  describe('recordAssistantReply', () => {
    it('inserts the assistant message, sets the title on the first turn, and bumps updated_at', async () => {
      query.mockResolvedValueOnce({ rows: [] }); // insert assistant message
      query.mockResolvedValueOnce({ rows: [{ content: 'how does auth work?' }] }); // exactly 1 user message -> first turn
      query.mockResolvedValueOnce({ rows: [] }); // title update
      query.mockResolvedValueOnce({ rows: [] }); // updated_at bump

      await service.recordAssistantReply('c1', 'it works like this', [{ id: 'e1', sourceType: 'comment' }], true);

      expect(query.mock.calls[0][0]).toContain("INSERT INTO conversation_messages");
      expect(query.mock.calls[0][1]).toEqual(['c1', 'it works like this', JSON.stringify([{ id: 'e1', sourceType: 'comment' }]), true]);
      expect(query.mock.calls[2][0]).toContain('UPDATE conversations SET title');
      expect(query.mock.calls[2][1]).toEqual(['how does auth work?', 'c1']);
      expect(query.mock.calls[3][0]).toContain('UPDATE conversations SET updated_at');
    });

    it('does not overwrite the title on later turns', async () => {
      query.mockResolvedValueOnce({ rows: [] }); // insert assistant message
      query.mockResolvedValueOnce({ rows: [{ content: 'q1' }, { content: 'q2' }] }); // 2+ user messages -> not the first turn
      query.mockResolvedValueOnce({ rows: [] }); // updated_at bump

      await service.recordAssistantReply('c1', 'another answer', [], true);

      expect(query).toHaveBeenCalledTimes(3);
      expect(query.mock.calls[2][0]).toContain('UPDATE conversations SET updated_at');
    });
  });
});
