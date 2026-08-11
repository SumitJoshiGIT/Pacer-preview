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
  deepseek: () => import("./deepseek-client.js")
};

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
  const client = await PROVIDER_LOADERS[provider]();
  return client.synthesizeAnswer(input);
}

export async function generateDocsSynthesis(input: GenerateDocsSynthesisInput): Promise<GenerateDocsSynthesisResult> {
  const provider = resolveProvider("DOCS_GENERATION_PROVIDER", "claude");
  const client = await PROVIDER_LOADERS[provider]();
  return client.generateDocsSynthesis(input);
}
