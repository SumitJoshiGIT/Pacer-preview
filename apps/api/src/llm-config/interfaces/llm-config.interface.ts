import type { LlmProviderName, SUPPORTED_PROVIDERS } from '@aetherintel/shared';

export type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

/** Never carries the decrypted key — hasApiKey is the only signal the frontend gets about whether one is stored. */
export interface LlmConfigSummary {
  provider: LlmProviderName;
  model: string | null;
  baseUrl: string | null;
  hasApiKey: boolean;
}
