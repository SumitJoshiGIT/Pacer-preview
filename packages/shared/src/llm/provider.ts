import * as claude from "./claude-client.js";
import * as gemini from "./gemini-client.js";
import * as openai from "./openai-client.js";
import * as deepseek from "./deepseek-client.js";
import type {
  SynthesizeAnswerInput,
  SynthesizeAnswerResult,
  GenerateDocsSynthesisInput,
  GenerateDocsSynthesisResult
} from "./shared.js";

export type {
  SynthesizeAnswerInput,
  SynthesizeAnswerResult,
  GenerateDocsSynthesisInput,
  GenerateDocsSynthesisResult
} from "./shared.js";

export type LlmProviderName = "claude" | "gemini" | "openai" | "deepseek";

interface ProviderClient {
  synthesizeAnswer(input: SynthesizeAnswerInput): Promise<SynthesizeAnswerResult>;
  generateDocsSynthesis(input: GenerateDocsSynthesisInput): Promise<GenerateDocsSynthesisResult>;
}

const PROVIDERS: Record<LlmProviderName, ProviderClient> = { claude, gemini, openai, deepseek };

function resolveProvider(envVar: string, fallback: LlmProviderName): LlmProviderName {
  const value = process.env[envVar];
  if (value === "claude" || value === "gemini" || value === "openai" || value === "deepseek") {
    return value;
  }
  return fallback;
}

/**
 * The actual "bring your own model" switch: which provider answers each
 * path is an env var away (RETRIEVAL_PROVIDER / DOCS_GENERATION_PROVIDER),
 * not a code change. Callers (apps/api/src/retrieval, apps/worker's
 * docs-generation processor) import synthesizeAnswer/generateDocsSynthesis
 * from here — never from a specific provider's client file directly — so
 * this dispatch is the only place that knows which provider is active.
 *
 * Defaults: gemini for the frequent, latency-sensitive Q&A path (cheapest
 * option with a real recurring free tier — see llm-integration.md §2's
 * comparison table); claude for the infrequent docs-generation path (kept
 * as the strongest available model, per the explicit call that cost
 * matters less there). Each provider client also has its own cheap-vs-
 * strong model split independent of this — e.g. selecting claude for
 * RETRIEVAL_PROVIDER still uses Haiku, not the Opus that
 * DOCS_GENERATION_PROVIDER=claude gets.
 */
export async function synthesizeAnswer(input: SynthesizeAnswerInput): Promise<SynthesizeAnswerResult> {
  const provider = resolveProvider("RETRIEVAL_PROVIDER", "gemini");
  return PROVIDERS[provider].synthesizeAnswer(input);
}

export async function generateDocsSynthesis(input: GenerateDocsSynthesisInput): Promise<GenerateDocsSynthesisResult> {
  const provider = resolveProvider("DOCS_GENERATION_PROVIDER", "claude");
  return PROVIDERS[provider].generateDocsSynthesis(input);
}
