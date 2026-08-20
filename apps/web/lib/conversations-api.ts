import { apiFetch, throwIfNotOk } from "./api-client";
import { parseSseStream } from "./sse-client";

export interface RetrievalCitation {
  id: string;
  sourceType: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: RetrievalCitation[];
  synthesized: boolean;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

export const conversationKeys = {
  list: (projectId: string) => ["projects", projectId, "conversations"] as const,
  detail: (projectId: string, conversationId: string) => ["projects", projectId, "conversations", conversationId] as const,
};

export async function listConversations(projectId: string): Promise<ConversationSummary[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/conversations`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ConversationSummary[] };
  return body.data;
}

export async function createConversation(projectId: string): Promise<ConversationSummary> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/conversations`, { method: "POST" });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ConversationSummary };
  return body.data;
}

export async function getConversation(projectId: string, conversationId: string): Promise<ConversationDetail> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/conversations/${conversationId}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ConversationDetail };
  return body.data;
}

export async function deleteConversation(projectId: string, conversationId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/conversations/${conversationId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}

export interface PostMessageHandlers {
  onToken: (text: string) => void;
  onDone: (citations: RetrievalCitation[]) => void;
  onFallback: (context: string, citations: RetrievalCitation[]) => void;
  onError: (message: string) => void;
}

/**
 * Streams a reply for a new message via the same event:/data: SSE framing
 * POST /projects/:projectId/query uses (token/done/fallback/error) — parsed
 * with the existing parseSseStream (built for the notifications stream,
 * reused as-is here). Throws (via throwIfNotOk) for an upfront non-SSE
 * error response (e.g. conversation not found) — only once headers confirm
 * a real event-stream response has started do we hand off to the parser.
 */
export async function postMessage(projectId: string, conversationId: string, content: string, handlers: PostMessageHandlers): Promise<void> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  await throwIfNotOk(res);
  if (!res.body) {
    throw new Error("Response had no body to stream");
  }

  for await (const frame of parseSseStream(res.body)) {
    if (frame.event === "token") {
      const { text } = JSON.parse(frame.data) as { text: string };
      handlers.onToken(text);
    } else if (frame.event === "done") {
      const { citations } = JSON.parse(frame.data) as { citations: RetrievalCitation[] };
      handlers.onDone(citations);
    } else if (frame.event === "fallback") {
      const { context, citations } = JSON.parse(frame.data) as { context: string; citations: RetrievalCitation[] };
      handlers.onFallback(context, citations);
    } else if (frame.event === "error") {
      const { message } = JSON.parse(frame.data) as { message: string };
      handlers.onError(message);
    }
  }
}
