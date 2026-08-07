import { NotImplementedError } from "../lib/errors.js";

export interface CommitTreeInput {
  repositoryId: string;
  commitSha: string;
  parentSha: string | null;
  authoredAt?: string;
}

export type TreeNodeType = "file" | "symbol" | "dependency";

export interface TreeNodeInput {
  commitTreeId: string;
  nodeType: TreeNodeType;
  path?: string;
  symbolName?: string;
  nodeHash: string;
  embeddingId?: string;
  metrics?: Record<string, unknown>;
}

export interface DependencyEdgeInput {
  fromNodeId: string;
  toNodeId: string;
  edgeType: string;
}

/**
 * Deterministic Postgres graph writer: repo -> commit -> tree -> file -> symbol -> dependency.
 * Never stores raw file contents (System Design §5, GitHub Integration §Design constraints).
 */
export class GraphStore {
  async upsertCommitTree(_input: CommitTreeInput): Promise<{ commitTreeId: string }> {
    throw new NotImplementedError("GraphStore.upsertCommitTree");
  }

  async upsertTreeNodes(_inputs: TreeNodeInput[]): Promise<void> {
    throw new NotImplementedError("GraphStore.upsertTreeNodes");
  }

  async upsertDependencyEdges(_inputs: DependencyEdgeInput[]): Promise<void> {
    throw new NotImplementedError("GraphStore.upsertDependencyEdges");
  }
}
