import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import type { RetrievalCitation } from '@aetherintel/shared';
import { PG_POOL } from '../database/database.module';
import { RetrievalService } from '../retrieval/retrieval.service';
import { ConversationSummary, ConversationDetail, ConversationMessage, MessageRole } from './interfaces/conversation.interface';

// Bounded history window — same "small fixed budget" philosophy as
// retrieveContext's TOP_K/MAX_CONTEXT_CHARS: enough for real multi-turn
// continuity without letting the prompt grow unboundedly.
const MAX_HISTORY_MESSAGES = 10;
const MAX_HISTORY_CHARS = 4000;
const TITLE_MAX_LENGTH = 60;

interface ConversationRow {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  role: MessageRole;
  content: string;
  citations: RetrievalCitation[];
  synthesized: boolean;
  created_at: string;
}

function mapConversationRow(row: ConversationRow): ConversationSummary {
  return { id: row.id, title: row.title, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapMessageRow(row: MessageRow): ConversationMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    citations: row.citations,
    synthesized: row.synthesized,
    createdAt: row.created_at
  };
}

/**
 * Persisted conversation threads over RetrievalService, with real multi-turn
 * memory: retrieval (embedding + pgvector search) runs on the raw latest
 * message only, but synthesis sees a bounded window of prior turns folded
 * into the question text — see buildHistoryAugmentedQuestion below. This
 * keeps packages/shared/src/llm/* completely untouched; history rides in
 * the `question` string RetrievalService.synthesize() already accepts, not
 * a new field.
 */
@Injectable()
export class ConversationService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly retrievalService: RetrievalService
  ) {}

  async listForProject(projectId: string, userId: string): Promise<ConversationSummary[]> {
    const result = await this.pool.query<ConversationRow>(
      `SELECT id, title, created_at, updated_at
         FROM conversations
        WHERE project_id = $1 AND user_id = $2
        ORDER BY updated_at DESC`,
      [projectId, userId]
    );
    return result.rows.map(mapConversationRow);
  }

  async create(projectId: string, userId: string): Promise<ConversationSummary> {
    const result = await this.pool.query<ConversationRow>(
      `INSERT INTO conversations (project_id, user_id) VALUES ($1, $2) RETURNING id, title, created_at, updated_at`,
      [projectId, userId]
    );
    return mapConversationRow(result.rows[0]);
  }

  // user_id is checked here, not by PermissionsGuard — a project member's
  // conversations are private to them, independent of their project role.
  private async requireOwnedConversation(conversationId: string, userId: string): Promise<ConversationRow> {
    const result = await this.pool.query<ConversationRow>(
      `SELECT id, title, created_at, updated_at FROM conversations WHERE id = $1 AND user_id = $2`,
      [conversationId, userId]
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Conversation not found');
    }
    return result.rows[0];
  }

  async getDetail(conversationId: string, userId: string): Promise<ConversationDetail> {
    const conversation = await this.requireOwnedConversation(conversationId, userId);
    const messages = await this.pool.query<MessageRow>(
      `SELECT id, role, content, citations, synthesized, created_at
         FROM conversation_messages
        WHERE conversation_id = $1
        ORDER BY created_at ASC`,
      [conversationId]
    );
    return { ...mapConversationRow(conversation), messages: messages.rows.map(mapMessageRow) };
  }

  async remove(conversationId: string, userId: string): Promise<void> {
    await this.requireOwnedConversation(conversationId, userId);
    await this.pool.query(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
  }

  /**
   * Resolves retrieval context for the new message and returns the exact
   * question to hand to RetrievalService.synthesize() — everything up
   * through that point. The controller owns streaming + persisting the
   * assistant reply (it holds the Response object); this only prepares the
   * turn and persists the user's half.
   */
  async prepareTurn(conversationId: string, projectId: string, userId: string, content: string) {
    await this.requireOwnedConversation(conversationId, userId);

    const historyResult = await this.pool.query<Pick<MessageRow, 'role' | 'content'>>(
      `SELECT role, content FROM conversation_messages
        WHERE conversation_id = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [conversationId, MAX_HISTORY_MESSAGES]
    );
    const history = historyResult.rows.reverse(); // chronological order

    await this.pool.query(
      `INSERT INTO conversation_messages (conversation_id, role, content, synthesized) VALUES ($1, 'user', $2, true)`,
      [conversationId, content]
    );

    const retrievedContext = await this.retrievalService.retrieveContext(content, projectId);
    const historyAugmentedQuestion = buildHistoryAugmentedQuestion(history, content);

    return { retrievedContext, historyAugmentedQuestion };
  }

  async recordAssistantReply(
    conversationId: string,
    text: string,
    citations: RetrievalCitation[],
    synthesized: boolean
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO conversation_messages (conversation_id, role, content, citations, synthesized)
       VALUES ($1, 'assistant', $2, $3, $4)`,
      [conversationId, text, JSON.stringify(citations), synthesized]
    );
    await this.maybeSetTitleFromFirstMessage(conversationId);
    await this.pool.query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [conversationId]);
  }

  private async maybeSetTitleFromFirstMessage(conversationId: string): Promise<void> {
    const result = await this.pool.query<{ content: string }>(
      `SELECT content FROM conversation_messages
        WHERE conversation_id = $1 AND role = 'user'
        ORDER BY created_at ASC
        LIMIT 2`,
      [conversationId]
    );
    if (result.rows.length !== 1) {
      return; // 0 shouldn't happen; 2+ means this isn't the first turn anymore
    }
    const title = result.rows[0].content.slice(0, TITLE_MAX_LENGTH);
    await this.pool.query(`UPDATE conversations SET title = $1 WHERE id = $2`, [title, conversationId]);
  }
}

function buildHistoryAugmentedQuestion(history: Array<{ role: MessageRole; content: string }>, latestQuestion: string): string {
  if (history.length === 0) {
    return latestQuestion;
  }
  let turns = history.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`);
  let joined = turns.join('\n');
  while (joined.length > MAX_HISTORY_CHARS && turns.length > 1) {
    turns = turns.slice(1); // drop the oldest turn first
    joined = turns.join('\n');
  }
  if (joined.length > MAX_HISTORY_CHARS) {
    joined = joined.slice(joined.length - MAX_HISTORY_CHARS);
  }
  return `Previous conversation:\n${joined}\n\nUser: ${latestQuestion}`;
}
