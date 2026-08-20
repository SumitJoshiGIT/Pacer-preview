// Canonical shapes now live in packages/shared (retrieveContext's own return
// type) since apps/worker's Slack-query processor needs them too — type-only
// import, erased by TS, so it never hits the ERR_REQUIRE_ESM issue a real
// value import of @aetherintel/shared has from this CJS app (see
// shared-llm.provider.ts).
export type { RetrievalCitation, RetrievedContext } from '@aetherintel/shared';
import type { RetrievalCitation } from '@aetherintel/shared';

/** NFR-3.2 made concrete at the API boundary: a synthesized answer, or the raw retrieved context on LLM failure. */
export type SynthesizeOutcome =
  | { synthesized: true; stream: AsyncIterable<string>; citations: RetrievalCitation[] }
  | { synthesized: false; context: string; citations: RetrievalCitation[] };
