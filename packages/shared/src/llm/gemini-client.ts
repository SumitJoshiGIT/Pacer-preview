import type { GoogleGenAI, ApiError } from "@google/genai";
import {
  DEFAULT_CITATION_INSTRUCTIONS,
  runWithFallback,
  type SynthesizeAnswerInput,
  type SynthesizeAnswerResult,
  type GenerateDocsSynthesisInput,
  type GenerateDocsSynthesisResult
} from "./shared.js";
import type { ProviderConfig } from "./provider.js";

let client: GoogleGenAI | undefined;
let ApiErrorCtor: typeof ApiError | undefined;

async function getGeminiClient(config?: ProviderConfig): Promise<GoogleGenAI> {
  if (config) {
    const apiKey = config.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured");
    }
    const mod = await import("@google/genai");
    ApiErrorCtor = mod.ApiError;
    return new mod.GoogleGenAI({ apiKey });
  }
  if (!client) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured");
    }
    const mod = await import("@google/genai");
    ApiErrorCtor = mod.ApiError;
    client = new mod.GoogleGenAI({ apiKey });
  }
  return client;
}

// gemini-3.1-flash-lite, deliberately not gemini-2.5-flash-lite: 2.5-flash-
// lite is scheduled for shutdown Oct 2026 per Google's own release notes —
// the wrong thing to default to for anything meant to outlive a few
// months. 3.1-flash-lite is also confirmed cheaper on both input/output
// than the newer 3.5-flash-lite (verified against ai.google.dev/gemini-api/
// docs/pricing, Aug 2026 — re-check before relying on this long-term, this
// landscape moves fast).
function getRetrievalModel(config?: ProviderConfig): string {
  return config?.model ?? process.env.GEMINI_RETRIEVAL_MODEL ?? "gemini-3.1-flash-lite";
}

// gemini-2.5-pro, not the "-preview"-suffixed gemini-3.1-pro-preview — GA
// model IDs only for a default; preview IDs can change or disappear
// without notice.
function getDocsGenerationModel(config?: ProviderConfig): string {
  return config?.model ?? process.env.GEMINI_DOCS_GENERATION_MODEL ?? "gemini-2.5-pro";
}

function isGeminiError(err: unknown): boolean {
  return ApiErrorCtor !== undefined && err instanceof ApiErrorCtor;
}

async function* textDeltasFrom(stream: AsyncIterable<{ text?: string }>): AsyncIterable<string> {
  for await (const chunk of stream) {
    if (chunk.text) {
      yield chunk.text;
    }
  }
}

/**
 * Bot Q&A synthesis — see claude-client.ts's synthesizeAnswer() for the
 * shared NFR-3.2 contract this implements and its KNOWN LIMITATION note
 * (this client has the same stream-construction-only try/catch coverage).
 *
 * No Gemini equivalent of Claude's cache_control is implemented here —
 * Gemini's context caching is a separate explicit API (create a cached
 * content resource ahead of time, reference it via a `cachedContent` id)
 * rather than a per-request flag, which is real additional work this pass
 * doesn't build.
 */
export async function synthesizeAnswer(input: SynthesizeAnswerInput, config?: ProviderConfig): Promise<SynthesizeAnswerResult> {
  const result = await runWithFallback(async () => {
    const gemini = await getGeminiClient(config);
    const stream = await gemini.models.generateContentStream({
      model: getRetrievalModel(config),
      contents: `${input.context}\n\nQuestion: ${input.question}`,
      config: {
        systemInstruction: input.citationInstructions ?? DEFAULT_CITATION_INSTRUCTIONS,
        maxOutputTokens: 1024
      }
    });
    return textDeltasFrom(stream);
  }, isGeminiError);

  if (!result.ok) {
    return result;
  }
  return { ok: true, stream: result.value };
}

export async function generateDocsSynthesis(input: GenerateDocsSynthesisInput, config?: ProviderConfig): Promise<GenerateDocsSynthesisResult> {
  const result = await runWithFallback(async () => {
    const gemini = await getGeminiClient(config);
    const response = await gemini.models.generateContent({
      model: getDocsGenerationModel(config),
      contents: `${input.prompt}\n\nContext:\n${input.context}`,
      config: { maxOutputTokens: 4096 }
    });

    if (!response.text) {
      throw new Error("Gemini response contained no text");
    }
    return response.text;
  }, isGeminiError);

  if (!result.ok) {
    return result;
  }
  return { ok: true, text: result.value };
}
