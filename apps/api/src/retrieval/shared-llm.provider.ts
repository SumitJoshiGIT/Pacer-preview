import type { embedTexts, retrieveContext, synthesizeAnswer } from '@aetherintel/shared';

export const SHARED_LLM = Symbol('SHARED_LLM');

export interface SharedLlmGateway {
  embedTexts: typeof embedTexts;
  synthesizeAnswer: typeof synthesizeAnswer;
  retrieveContext: typeof retrieveContext;
}

/**
 * apps/api compiles to CommonJS but @aetherintel/shared is pure ESM — a
 * static `import` throws ERR_REQUIRE_ESM at load time (confirmed directly:
 * a trivial Jest spec importing a file with a static import of this package
 * failed with "SyntaxError: Unexpected token 'export'"). A dynamic
 * `import()` is the real fix (same interop Node supports for any CJS
 * module loading ESM), but Jest's own module runtime can't execute a real
 * dynamic import() without --experimental-vm-modules, regardless of
 * mocking. Isolating it behind this one DI provider means only the actual
 * running process (verified by booting the built app — RetrievalModule
 * initializes and the route maps cleanly) ever calls it; every test
 * substitutes a fake SharedLlmGateway via `{ provide: SHARED_LLM, useValue }`
 * and never triggers this factory at all.
 */
export async function createSharedLlmGateway(): Promise<SharedLlmGateway> {
  const shared = await import('@aetherintel/shared');
  return { embedTexts: shared.embedTexts, synthesizeAnswer: shared.synthesizeAnswer, retrieveContext: shared.retrieveContext };
}
