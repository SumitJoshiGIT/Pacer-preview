export interface RetrievalCitation {
  id: string;
  sourceType: string;
}

export interface RetrievedContext {
  /** Pre-formatted, merged/ranked context text — citation ids already inline, ready for Claude. */
  text: string;
  citations: RetrievalCitation[];
}

/** NFR-3.2 made concrete at the API boundary: a synthesized answer, or the raw retrieved context on LLM failure. */
export type SynthesizeOutcome =
  | { synthesized: true; stream: AsyncIterable<string>; citations: RetrievalCitation[] }
  | { synthesized: false; context: string; citations: RetrievalCitation[] };
