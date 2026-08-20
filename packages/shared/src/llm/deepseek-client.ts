import type OpenAI from "openai";
import type { APIError } from "openai";
import {
  DEFAULT_CITATION_INSTRUCTIONS,
  runWithFallback,
  type SynthesizeAnswerInput,
  type SynthesizeAnswerResult,
  type GenerateDocsSynthesisInput,
  type GenerateDocsSynthesisResult
} from "./shared.js";
import type { ProviderConfig } from "./provider.js";

const DEEPSEEK_BASE_URL = "https://api.deepseek.com";

let client: OpenAI | undefined;
let APIErrorCtor: typeof APIError | undefined;

async function getDeepSeekClient(config?: ProviderConfig): Promise<OpenAI> {
  if (config) {
    const apiKey = config.apiKey ?? process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      throw new Error("DEEPSEEK_API_KEY is not configured");
    }
    const mod = await import("openai");
    APIErrorCtor = mod.APIError;
    return new mod.default({ apiKey, baseURL: config.baseUrl ?? DEEPSEEK_BASE_URL });
  }
  if (!client) {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      throw new Error("DEEPSEEK_API_KEY is not configured");
    }
    // DeepSeek's API is OpenAI-compatible — same SDK, just a different
    // baseURL and key. No separate DeepSeek SDK dependency needed.
    // Confirmed via api-docs.deepseek.com: the compatibility layer is NOT a
    // perfect mirror of OpenAI's own API — see getRetrievalModel()'s
    // sibling calls below using `max_tokens`, not OpenAI's newer
    // `max_completion_tokens`, and no `reasoning_effort` param at all.
    const mod = await import("openai");
    APIErrorCtor = mod.APIError;
    client = new mod.default({ apiKey, baseURL: DEEPSEEK_BASE_URL });
  }
  return client;
}

// deepseek-v4-flash — DeepSeek's own pricing docs (api-docs.deepseek.com/
// quick_start/pricing, checked Aug 2026) explicitly flag an upcoming price
// increase ("a significant increase expected"). Re-check that page before
// relying on this being the cheapest option long-term.
function getRetrievalModel(config?: ProviderConfig): string {
  return config?.model ?? process.env.DEEPSEEK_RETRIEVAL_MODEL ?? "deepseek-v4-flash";
}

function getDocsGenerationModel(config?: ProviderConfig): string {
  return config?.model ?? process.env.DEEPSEEK_DOCS_GENERATION_MODEL ?? "deepseek-v4-pro";
}

function isDeepSeekError(err: unknown): boolean {
  return APIErrorCtor !== undefined && err instanceof APIErrorCtor;
}

async function* textDeltasFrom(
  stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>
): AsyncIterable<string> {
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content;
    if (delta) {
      yield delta;
    }
  }
}

/**
 * Bot Q&A synthesis — see claude-client.ts's synthesizeAnswer() for the
 * shared NFR-3.2 contract and its KNOWN LIMITATION note (applies here too).
 */
export async function synthesizeAnswer(input: SynthesizeAnswerInput, config?: ProviderConfig): Promise<SynthesizeAnswerResult> {
  const result = await runWithFallback(async () => {
    const deepseek = await getDeepSeekClient(config);
    const stream = await deepseek.chat.completions.create({
      model: getRetrievalModel(config),
      max_tokens: 1024,
      stream: true,
      messages: [
        { role: "system", content: input.citationInstructions ?? DEFAULT_CITATION_INSTRUCTIONS },
        { role: "user", content: `${input.context}\n\nQuestion: ${input.question}` }
      ]
    });
    return textDeltasFrom(stream);
  }, isDeepSeekError);

  if (!result.ok) {
    return result;
  }
  return { ok: true, stream: result.value };
}

export async function generateDocsSynthesis(input: GenerateDocsSynthesisInput, config?: ProviderConfig): Promise<GenerateDocsSynthesisResult> {
  const result = await runWithFallback(async () => {
    const deepseek = await getDeepSeekClient(config);
    const response = await deepseek.chat.completions.create({
      model: getDocsGenerationModel(config),
      max_tokens: 4096,
      messages: [{ role: "user", content: `${input.prompt}\n\nContext:\n${input.context}` }]
    });

    const text = response.choices[0]?.message?.content;
    if (!text) {
      throw new Error("DeepSeek response contained no text");
    }
    return text;
  }, isDeepSeekError);

  if (!result.ok) {
    return result;
  }
  return { ok: true, text: result.value };
}
