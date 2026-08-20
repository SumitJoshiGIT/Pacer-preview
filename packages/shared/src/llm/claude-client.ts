import type Anthropic from "@anthropic-ai/sdk";
import {
  DEFAULT_CITATION_INSTRUCTIONS,
  runWithFallback,
  type SynthesizeAnswerInput,
  type SynthesizeAnswerResult,
  type GenerateDocsSynthesisInput,
  type GenerateDocsSynthesisResult
} from "./shared.js";
import type { ProviderConfig } from "./provider.js";

// Lazy, not module-load-time — same reasoning as voyage-client.ts's
// getVoyageClient(): apps/api and apps/worker each load their own .env at
// process start, and constructing this at import time risks capturing an
// undefined key before dotenv has run.
let client: Anthropic | undefined;
// Cached alongside `client`, set together in the same branch below, so
// there's no window where `client` exists but this doesn't: isClaudeError()
// (called synchronously from runWithFallback's catch block) needs the
// SDK's own error class for `instanceof`, without re-importing — the SDK
// import itself is now dynamic (see getClaudeClient()) so this class
// reference isn't available as a static top-level binding anymore.
let AnthropicCtor: typeof Anthropic | undefined;

async function getClaudeClient(config?: ProviderConfig): Promise<Anthropic> {
  // A BYOM config always builds a fresh, uncached client — cheap (no
  // network call at construction) and avoids one org's key leaking into
  // another org's request via the shared module-scope singleton.
  if (config) {
    const mod = await import("@anthropic-ai/sdk");
    AnthropicCtor = mod.default;
    return new mod.default(config.apiKey ? { apiKey: config.apiKey } : undefined);
  }
  if (!client) {
    const mod = await import("@anthropic-ai/sdk");
    AnthropicCtor = mod.default;
    client = new mod.default();
  }
  return client;
}

// Haiku, not Sonnet — cost-conscious default for the frequent, latency-
// sensitive Q&A path even when Claude is the selected provider (see
// llm-integration.md §2's provider-comparison table). Still env-overridable
// per-provider, independent of which provider RETRIEVAL_PROVIDER selects.
// A BYOM config's own model override takes priority over both.
function getRetrievalModel(config?: ProviderConfig): string {
  return config?.model ?? process.env.CLAUDE_RETRIEVAL_MODEL ?? "claude-haiku-4-5";
}

// Opus, not Haiku/Sonnet — this path is async/infrequent, so quality beats
// cost here specifically (per the user's own call: keep a stronger model
// for docs generation regardless of which provider is cheapest overall).
function getDocsGenerationModel(config?: ProviderConfig): string {
  return config?.model ?? process.env.CLAUDE_DOCS_GENERATION_MODEL ?? "claude-opus-5";
}

// AnthropicCtor is only unset here if getClaudeClient() never got as far as
// resolving — e.g. the dynamic import() itself failed. In that case the
// thrown error isn't an Anthropic.APIError anyway, so returning false
// (causing runWithFallback to rethrow rather than swallow it as
// "llm_unavailable") is the correct behavior, not just a fallback guard.
function isClaudeError(err: unknown): boolean {
  return AnthropicCtor !== undefined && err instanceof AnthropicCtor.APIError;
}

// Typed against MessageStreamEvent (re-exported off Anthropic) rather than
// the MessageStream class itself — that class lives at a lib/ subpath and
// isn't re-exported off the top-level Anthropic namespace, but it does
// implement AsyncIterable<MessageStreamEvent>, which is all this needs.
async function* textDeltasFrom(stream: AsyncIterable<Anthropic.MessageStreamEvent>): AsyncIterable<string> {
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield event.delta.text;
    }
  }
}

/**
 * Bot Q&A synthesis (FR-4.1, POST /query) — streamed, low effort, cached
 * system prompt, per llm-integration.md §2's NFR-1.2 latency budget.
 *
 * KNOWN LIMITATION (boilerplate scope, not production-hardened): the
 * try/catch here only covers stream *construction*. `messages.stream()`
 * opens the HTTP connection lazily — a 429/5xx that the API returns after
 * the connection is already open surfaces when the caller iterates
 * `result.stream`, not here, so it will NOT be caught by runWithFallback.
 * A hardened version would peek the first chunk before returning `ok: true`
 * (buffer-and-replay), or the caller (apps/api/src/retrieval) would wrap its
 * own consumption loop in a second try/catch. Neither is done in this pass
 * — true of every provider client in this directory, not just this one.
 */
export async function synthesizeAnswer(input: SynthesizeAnswerInput, config?: ProviderConfig): Promise<SynthesizeAnswerResult> {
  const result = await runWithFallback(async () => {
    const anthropic = await getClaudeClient(config);
    const stream = anthropic.messages.stream({
      model: getRetrievalModel(config),
      max_tokens: 1024,
      output_config: { effort: "low" },
      system: [
        {
          type: "text",
          text: input.citationInstructions ?? DEFAULT_CITATION_INSTRUCTIONS,
          // Stable across every /query call — see llm-integration.md §2 on
          // why this is the one part of a RAG prompt worth caching. No
          // equivalent is implemented in the other provider clients this
          // pass (Gemini/OpenAI/DeepSeek's caching mechanisms differ enough
          // to be genuinely separate work, not a copy-paste of this).
          cache_control: { type: "ephemeral" }
        }
      ],
      messages: [{ role: "user", content: `${input.context}\n\nQuestion: ${input.question}` }]
    });
    return textDeltasFrom(stream);
  }, isClaudeError);

  if (!result.ok) {
    return result;
  }
  return { ok: true, stream: result.value };
}

/**
 * FR-3.4 docs generation — non-streaming, high effort, no latency budget
 * (async worker job, human-reviewed before indexing). See
 * llm-integration.md §4 for the flow and the open tree_nodes review-status
 * schema gap this feeds into.
 */
export async function generateDocsSynthesis(input: GenerateDocsSynthesisInput, config?: ProviderConfig): Promise<GenerateDocsSynthesisResult> {
  const result = await runWithFallback(async () => {
    const anthropic = await getClaudeClient(config);
    const response = await anthropic.messages.create({
      model: getDocsGenerationModel(config),
      max_tokens: 4096,
      output_config: { effort: "high" },
      messages: [{ role: "user", content: `${input.prompt}\n\nContext:\n${input.context}` }]
    });

    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new Error("Claude response contained no text block");
    }
    return textBlock.text;
  }, isClaudeError);

  if (!result.ok) {
    return result;
  }
  return { ok: true, text: result.value };
}
