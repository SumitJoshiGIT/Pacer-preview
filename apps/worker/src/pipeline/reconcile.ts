import { NotImplementedError } from "../lib/errors.js";

export interface ReconciliationReport {
  checkedNodes: number;
  missingEmbeddings: string[];
}

/** Every `tree_nodes.embedding_id` must exist in `embeddings` — System Design §14. */
export async function reconcileEmbeddings(): Promise<ReconciliationReport> {
  throw new NotImplementedError("reconcileEmbeddings");
}
