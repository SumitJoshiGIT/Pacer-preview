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

export type LlmProviderName = "claude" | "gemini" | "openai" | "deepseek" | "ollama";

/**
 * Metadata the frontend's "AI Model" org-settings form (and this dispatcher
 * itself) both need — which fields a given provider actually requires. The
 * literal list of supported providers the user asked for.
 */
export const SUPPORTED_PROVIDERS = [
  { id: "claude", label: "Claude (Anthropic)", requiresApiKey: true, requiresBaseUrl: false },
  { id: "gemini", label: "Gemini (Google)", requiresApiKey: true, requiresBaseUrl: false },
  { id: "openai", label: "OpenAI", requiresApiKey: true, requiresBaseUrl: false },
  { id: "deepseek", label: "DeepSeek", requiresApiKey: true, requiresBaseUrl: false },
  { id: "ollama", label: "Ollama (self-hosted)", requiresApiKey: false, requiresBaseUrl: true }
] as const satisfies readonly { id: LlmProviderName; label: string; requiresApiKey: boolean; requiresBaseUrl: boolean }[];

/**
 * Real per-org bring-your-own-model override — when supplied, bypasses
 * resolveProvider()'s env-var lookup entirely and is threaded down to the
 * dispatched client, which constructs a fresh SDK client from these fields
 * instead of touching its module-level singleton (see e.g. gemini-client.ts's
 * buildGeminiClient). apiKey/baseUrl/model are all optional since not every
 * provider needs all three (Ollama typically needs no key; every provider
 * falls back to its own literal default model when model is omitted).
 */
export interface ProviderConfig {
  provider: LlmProviderName;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

interface ProviderClient {
  synthesizeAnswer(input: SynthesizeAnswerInput, config?: ProviderConfig): Promise<SynthesizeAnswerResult>;
  generateDocsSynthesis(input: GenerateDocsSynthesisInput, config?: ProviderConfig): Promise<GenerateDocsSynthesisResult>;
}

// Dynamic import() thunks, not a static `import * as X from "./x-client.js"`
// map — each provider's client module (and therefore its SDK's full
// dependency tree: @anthropic-ai/sdk / @google/genai / openai) is only
// loaded into memory the first time THAT provider is actually dispatched
// to below, not unconditionally on every apps/api boot. This matters
// because RetrievalModule (and therefore this file) loads on every boot
// regardless of which single provider is actually configured — see the
// Render OOM investigation this fixed.
const PROVIDER_LOADERS: Record<LlmProviderName, () => Promise<ProviderClient>> = {
  claude: () => import("./claude-client.js"),
  gemini: () => import("./gemini-client.js"),
  openai: () => import("./openai-client.js"),
  deepseek: () => import("./deepseek-client.js"),
  ollama: () => import("./ollama-client.js")
};

function resolveProvider(envVar: string, fallback: LlmProviderName): LlmProviderName {
  const value = process.env[envVar];
  if (value === "claude" || value === "gemini" || value === "openai" || value === "deepseek" || value === "ollama") {
    return value;
  }
  return fallback;
}

/**
 * Two independent levers, not one: RETRIEVAL_PROVIDER/DOCS_GENERATION_PROVIDER
 * env vars set the *operator's* default provider (unchanged from before this
 * pass) — real per-org bring-your-own-model is the optional `config` param,
 * resolved by the caller (apps/api/src/llm-config's LlmConfigService,
 * consulted by RetrievalService.synthesize()) from that org's
 * llm_provider_configs row and passed in here. When `config` is omitted
 * (the default — most orgs never touch this), behavior is byte-identical to
 * before: env-var resolution, the client's own module-level singleton.
 *
 * Defaults (env-var path only): gemini for the frequent, latency-sensitive
 * Q&A path (cheapest option with a real recurring free tier — see
 * llm-integration.md §2's comparison table); claude for the infrequent
 * docs-generation path (kept as the strongest available model, per the
 * explicit call that cost matters less there).
 */
export async function synthesizeAnswer(input: SynthesizeAnswerInput, config?: ProviderConfig): Promise<SynthesizeAnswerResult> {
  const provider = config?.provider ?? resolveProvider("RETRIEVAL_PROVIDER", "gemini");
  const client = await PROVIDER_LOADERS[provider]();
  return client.synthesizeAnswer(input, config);
}

export async function generateDocsSynthesis(input: GenerateDocsSynthesisInput, config?: ProviderConfig): Promise<GenerateDocsSynthesisResult> {
  const provider = config?.provider ?? resolveProvider("DOCS_GENERATION_PROVIDER", "claude");
  const client = await PROVIDER_LOADERS[provider]();
  return client.generateDocsSynthesis(input, config);
}
