import type { foldImpact, foldOwnership } from '@aetherintel/shared';

export const SHARED_OWNERSHIP = Symbol('SHARED_OWNERSHIP');

export interface SharedOwnershipGateway {
  foldOwnership: typeof foldOwnership;
  foldImpact: typeof foldImpact;
}

/**
 * Same DI-seam pattern as retrieval/shared-llm.provider.ts, for the same
 * reason: apps/api compiles to CommonJS, @aetherintel/shared is pure ESM, a
 * static import throws ERR_REQUIRE_ESM at load time. foldOwnership() itself
 * is a plain synchronous function once resolved — only obtaining the
 * reference to it needs the dynamic import().
 */
export async function createSharedOwnershipGateway(): Promise<SharedOwnershipGateway> {
  const shared = await import('@aetherintel/shared');
  return { foldOwnership: shared.foldOwnership, foldImpact: shared.foldImpact };
}
