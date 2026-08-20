import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("../pipeline/pool.js", () => ({ pool: { query } }));

const retrieveContext = vi.fn();
const synthesizeAnswer = vi.fn();
const getPathOwners = vi.fn();
const decrypt = vi.fn((v: string) => v.replace(/^encrypted\(|\)$/g, ""));

vi.mock("@aetherintel/shared", () => ({ retrieveContext, synthesizeAnswer, getPathOwners, decrypt }));

const { processSlackQueryEvent } = await import("../processors/slack-query.js");

function jsonResponse(body: unknown): Response {
  return { json: async () => body } as Response;
}

function baseJob(overrides: Partial<Parameters<typeof processSlackQueryEvent>[0]> = {}) {
  return {
    eventId: "ev-1",
    teamId: "T1",
    channelId: "C1",
    userId: "U1",
    question: "how does auth work?",
    threadTs: "1.1",
    ...overrides
  };
}

describe("processSlackQueryEvent", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    query.mockReset();
    retrieveContext.mockReset();
    synthesizeAnswer.mockReset();
    getPathOwners.mockReset();
    decrypt.mockClear();
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("skips silently when the channel is not bound to any project", async () => {
    query.mockResolvedValueOnce({ rows: [] }); // slack_channel_projects lookup

    await processSlackQueryEvent(baseJob());

    expect(retrieveContext).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips silently when no repository is connected to the bound project", async () => {
    query.mockResolvedValueOnce({ rows: [{ project_id: "proj-1", slack_installation_id: "install-1" }] });
    query.mockResolvedValueOnce({ rows: [] }); // repositories lookup -> none
    query.mockResolvedValueOnce({ rows: [{ org_id: "org-1", bot_access_token_encrypted: "encrypted(xoxb-1)" }] }); // installation

    await processSlackQueryEvent(baseJob());

    expect(retrieveContext).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts a synthesized answer with citations back to the thread on success", async () => {
    query.mockResolvedValueOnce({ rows: [{ project_id: "proj-1", slack_installation_id: "install-1" }] });
    query.mockResolvedValueOnce({ rows: [{ id: "repo-1" }] });
    query.mockResolvedValueOnce({ rows: [{ org_id: "org-1", bot_access_token_encrypted: "encrypted(xoxb-1)" }] });
    retrieveContext.mockResolvedValue({
      text: "some context",
      citations: [{ id: "emb-1", sourceType: "comment" }]
    });
    async function* stream() {
      yield "The answer is ";
      yield "42.";
    }
    synthesizeAnswer.mockResolvedValue({ ok: true, stream: stream() });
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await processSlackQueryEvent(baseJob());

    expect(decrypt).toHaveBeenCalledWith("encrypted(xoxb-1)");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://slack.com/api/chat.postMessage");
    expect(init.headers.Authorization).toBe("Bearer xoxb-1");
    const body = JSON.parse(init.body);
    expect(body.channel).toBe("C1");
    expect(body.thread_ts).toBe("1.1");
    expect(body.text).toContain("The answer is 42.");
    expect(body.text).toContain("comment) emb-1");
  });

  it("degrades to raw context (no crash) when synthesis reports unavailable", async () => {
    query.mockResolvedValueOnce({ rows: [{ project_id: "proj-1", slack_installation_id: "install-1" }] });
    query.mockResolvedValueOnce({ rows: [{ id: "repo-1" }] });
    query.mockResolvedValueOnce({ rows: [{ org_id: "org-1", bot_access_token_encrypted: "encrypted(xoxb-1)" }] });
    retrieveContext.mockResolvedValue({ text: "raw retrieved text", citations: [] });
    synthesizeAnswer.mockResolvedValue({ ok: false, reason: "llm_unavailable" });
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await processSlackQueryEvent(baseJob());

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.text).toContain("raw retrieved text");
    expect(body.text).toContain("AI synthesis isn't available right now");
  });

  it("degrades gracefully (does not throw) when synthesizeAnswer itself throws (known gemini-client gap)", async () => {
    query.mockResolvedValueOnce({ rows: [{ project_id: "proj-1", slack_installation_id: "install-1" }] });
    query.mockResolvedValueOnce({ rows: [{ id: "repo-1" }] });
    query.mockResolvedValueOnce({ rows: [{ org_id: "org-1", bot_access_token_encrypted: "encrypted(xoxb-1)" }] });
    retrieveContext.mockResolvedValue({ text: "raw context", citations: [] });
    synthesizeAnswer.mockRejectedValue(new Error("GEMINI_API_KEY is not configured"));
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await expect(processSlackQueryEvent(baseJob())).resolves.toBeUndefined();

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.text).toContain("raw context");
  });

  it("appends a delegation line naming (or @mentioning) the top owner of a cited code file", async () => {
    query.mockResolvedValueOnce({ rows: [{ project_id: "proj-1", slack_installation_id: "install-1" }] });
    query.mockResolvedValueOnce({ rows: [{ id: "repo-1" }] });
    query.mockResolvedValueOnce({ rows: [{ org_id: "org-1", bot_access_token_encrypted: "encrypted(xoxb-1)" }] });
    retrieveContext.mockResolvedValue({
      text: "context",
      citations: [{ id: "hash-a", sourceType: "code" }]
    });
    async function* stream() {
      yield "answer";
    }
    synthesizeAnswer.mockResolvedValue({ ok: true, stream: stream() });
    query.mockResolvedValueOnce({ rows: [{ path: "src/auth.ts" }] }); // tree_nodes lookup by node_hash
    getPathOwners.mockResolvedValue([{ authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 0.8 }]);
    query.mockResolvedValueOnce({ rows: [{ slack_user_id: "U999" }] }); // slack_identity_links match
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await processSlackQueryEvent(baseJob());

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.text).toContain("<@U999>");
    expect(body.text).toContain("src/auth.ts");
    expect(body.text).toContain("80%");
  });

  it("omits the delegation line when no citation is a code citation", async () => {
    query.mockResolvedValueOnce({ rows: [{ project_id: "proj-1", slack_installation_id: "install-1" }] });
    query.mockResolvedValueOnce({ rows: [{ id: "repo-1" }] });
    query.mockResolvedValueOnce({ rows: [{ org_id: "org-1", bot_access_token_encrypted: "encrypted(xoxb-1)" }] });
    retrieveContext.mockResolvedValue({ text: "context", citations: [{ id: "emb-1", sourceType: "comment" }] });
    async function* stream() {
      yield "answer";
    }
    synthesizeAnswer.mockResolvedValue({ ok: true, stream: stream() });
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await processSlackQueryEvent(baseJob());

    expect(getPathOwners).not.toHaveBeenCalled();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.text).not.toContain("Likely owner");
  });
});
