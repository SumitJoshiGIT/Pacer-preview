import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

// Duplicated from packages/shared/src/llm/provider.ts's SUPPORTED_PROVIDERS
// ids rather than imported: class-validator's @IsIn needs this array at
// class-definition time (import time), but @aetherintel/shared is ESM-only
// and this app compiles to CJS — the same ERR_REQUIRE_ESM issue every other
// static import of that package hits here (see shared-llm.provider.ts).
// Keep in sync with SUPPORTED_PROVIDERS's `id` list.
const PROVIDER_IDS = ['claude', 'gemini', 'openai', 'deepseek', 'ollama'] as const;
type ProviderId = (typeof PROVIDER_IDS)[number];

export class UpdateLlmConfigDto {
  @IsIn(PROVIDER_IDS)
  provider: ProviderId;

  // Omit to leave the currently-stored key untouched (e.g. saving a model
  // override shouldn't force re-entering the key) — only a provider switch
  // or an explicit new value replaces it. See LlmConfigService.upsert.
  @IsOptional()
  @IsString()
  @MinLength(1)
  apiKey?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  model?: string;
}
