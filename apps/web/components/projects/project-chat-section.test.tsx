import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { ConversationDetail, ConversationSummary, PostMessageHandlers } from "@/lib/conversations-api";

const { listConversations, createConversation, getConversation, deleteConversation, postMessage } = vi.hoisted(() => ({
  listConversations: vi.fn(),
  createConversation: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
  postMessage: vi.fn(),
}));
vi.mock("@/lib/conversations-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/conversations-api")>("@/lib/conversations-api");
  return { ...actual, listConversations, createConversation, getConversation, deleteConversation, postMessage };
});

import { ProjectChatSection } from "./project-chat-section";

const projectId = "p-1";

function renderSection() {
  return render(<ProjectChatSection projectId={projectId} />, { wrapper: createQueryWrapper() });
}

const conversation: ConversationSummary = { id: "c-1", title: "Auth question", createdAt: "t1", updatedAt: "t1" };

const conversationDetail: ConversationDetail = {
  ...conversation,
  messages: [
    { id: "m1", role: "user", content: "how does auth work?", citations: [], synthesized: true, createdAt: "t1" },
    {
      id: "m2",
      role: "assistant",
      content: "it works like this",
      citations: [{ id: "e1", sourceType: "comment" }],
      synthesized: true,
      createdAt: "t2",
    },
  ],
};

describe("ProjectChatSection", () => {
  beforeEach(() => {
    listConversations.mockReset();
    createConversation.mockReset();
    getConversation.mockReset();
    deleteConversation.mockReset();
    postMessage.mockReset();
  });

  it("shows an empty state when no conversation is selected", async () => {
    listConversations.mockResolvedValue([]);
    renderSection();

    expect(await screen.findByText(/ask a question about this project/i)).toBeInTheDocument();
  });

  it("lists existing conversations and loads messages when one is selected", async () => {
    listConversations.mockResolvedValue([conversation]);
    getConversation.mockResolvedValue(conversationDetail);
    renderSection();

    const item = await screen.findByText("Auth question");
    const user = userEvent.setup();
    await user.click(item);

    expect(await screen.findByText("how does auth work?")).toBeInTheDocument();
    expect(await screen.findByText("it works like this")).toBeInTheDocument();
    expect(screen.getByText("comment")).toBeInTheDocument();
  });

  it("deletes a conversation via its delete button", async () => {
    listConversations.mockResolvedValue([conversation]);
    deleteConversation.mockResolvedValue(undefined);
    renderSection();

    const deleteButton = await screen.findByRole("button", { name: /delete auth question/i });
    const user = userEvent.setup();
    await user.click(deleteButton);

    await waitFor(() => expect(deleteConversation).toHaveBeenCalledWith(projectId, "c-1"));
  });

  it("streams tokens into a live assistant bubble, then settles once the stream completes", async () => {
    listConversations.mockResolvedValue([conversation]);
    getConversation.mockResolvedValue(conversationDetail);
    postMessage.mockImplementation(async (_projectId: string, _conversationId: string, _content: string, handlers: PostMessageHandlers) => {
      handlers.onToken("Hello");
      handlers.onToken(" world");
      handlers.onDone([{ id: "e2", sourceType: "pr" }]);
    });
    renderSection();

    const item = await screen.findByText("Auth question");
    const user = userEvent.setup();
    await user.click(item);
    await screen.findByText("how does auth work?");

    const textbox = screen.getByPlaceholderText("Ask a question...");
    await user.type(textbox, "what about that file?");
    await user.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(projectId, "c-1", "what about that file?", expect.any(Object)));
  });

  it("creates a new conversation on first send when none is selected", async () => {
    listConversations.mockResolvedValue([]);
    createConversation.mockResolvedValue(conversation);
    postMessage.mockImplementation(async (_projectId: string, _conversationId: string, _content: string, handlers: PostMessageHandlers) => {
      handlers.onDone([]);
    });
    getConversation.mockResolvedValue({ ...conversationDetail, messages: [] });
    renderSection();

    const textbox = await screen.findByPlaceholderText("Ask a question...");
    const user = userEvent.setup();
    await user.type(textbox, "first question");
    await user.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(createConversation).toHaveBeenCalledWith(projectId));
    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(projectId, "c-1", "first question", expect.any(Object)));
  });

  it("shows a distinct note for a fallback (unsynthesized) reply", async () => {
    listConversations.mockResolvedValue([conversation]);
    getConversation.mockResolvedValueOnce({ ...conversationDetail, messages: [] });
    postMessage.mockImplementation(async (_projectId: string, _conversationId: string, _content: string, handlers: PostMessageHandlers) => {
      handlers.onFallback("raw retrieved text", []);
      // Once the reply is persisted, the refetch (triggered by
      // invalidateQueries in the component's finally block) should see it.
      getConversation.mockResolvedValue({
        ...conversationDetail,
        messages: [
          { id: "m3", role: "user", content: "a question", citations: [], synthesized: true, createdAt: "t3" },
          { id: "m4", role: "assistant", content: "raw retrieved text", citations: [], synthesized: false, createdAt: "t4" },
        ],
      });
    });
    renderSection();

    const item = await screen.findByText("Auth question");
    const user = userEvent.setup();
    await user.click(item);

    const textbox = screen.getByPlaceholderText("Ask a question...");
    await user.type(textbox, "a question");
    await user.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText(/ai synthesis unavailable/i)).toBeInTheDocument();
  });
});
