import type { SUPPORTED_PROVIDERS } from '@aetherintel/shared';

export const SHARED_LLM_CATALOG = Symbol('SHARED_LLM_CATALOG');

export interface SharedLlmCatalogGateway {
  supportedProviders: typeof SUPPORTED_PROVIDERS;
}

/**
 * Same DI-seam pattern as ../common/shared-crypto.provider.ts and
 * ../retrieval/shared-llm.provider.ts, for the same CJS/ESM reason —
 * SUPPORTED_PROVIDERS is a real value export of the ESM-only
 * @aetherintel/shared package, not just a type, so it needs the dynamic
 * import() gateway too.
 */
export async function createSharedLlmCatalogGateway(): Promise<SharedLlmCatalogGateway> {
  const shared = await import('@aetherintel/shared');
  return { supportedProviders: shared.SUPPORTED_PROVIDERS };
}
