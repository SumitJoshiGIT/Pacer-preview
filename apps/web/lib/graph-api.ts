import { apiFetch, throwIfNotOk } from "./api-client";

export interface FileTreeEntry {
  path: string;
  nodeType: string;
  nodeHash: string;
  metrics: Record<string, unknown> | null;
  discussionCount: number;
}

export interface DiscussionEntry {
  id: string;
  source: string;
  externalId: string;
  hunkStartLine: number | null;
  hunkEndLine: number | null;
  authorName: string | null;
  authorEmail: string | null;
  createdAt: string;
  commitSha: string;
}

export interface FileTree {
  commitSha: string;
  authorName: string | null;
  authorEmail: string | null;
  authoredAt: string | null;
  files: FileTreeEntry[];
}

export interface FileHistoryEntry {
  commitSha: string;
  authorName: string | null;
  authorEmail: string | null;
  authoredAt: string | null;
  nodeHash: string;
  metrics: Record<string, unknown> | null;
}

export interface OwnershipOwner {
  authorName: string | null;
  authorEmail: string | null;
  share: number;
}

export interface OwnershipEntry {
  path: string;
  owners: OwnershipOwner[];
  isKnowledgeIsland: boolean;
}

export interface Ownership {
  files: OwnershipEntry[];
  knowledgeIslandCount: number;
}

export interface ImpactComponents {
  churnAdjustedDiffSize: number;
  hotspotProximity: number;
  reviewEngagement: number | null;
}

export interface ImpactEntry {
  authorName: string | null;
  authorEmail: string | null;
  pathPrefix: string;
  score: number;
  components: ImpactComponents;
}

export interface Impact {
  entries: ImpactEntry[];
}

export interface GraphEdge {
  fromPath: string;
  toPath: string;
  edgeType: string;
  // Only set for a symbol-level 'uses' edge — an 'imports' edge connects
  // two whole files and leaves these undefined.
  fromSymbol?: string;
  toSymbol?: string;
  label?: string;
}

export interface GraphSymbol {
  path: string;
  symbolName: string;
  kind: string | null;
  startLine: number | null;
  endLine: number | null;
}

export interface ProjectGraph {
  nodes: FileTreeEntry[];
  symbols: GraphSymbol[];
  edges: GraphEdge[];
}

export const graphKeys = {
  tree: (projectId: string) => ["projects", projectId, "graph", "tree"] as const,
  fileHistory: (projectId: string, path: string) => ["projects", projectId, "graph", "files", "history", path] as const,
  ownership: (projectId: string) => ["projects", projectId, "graph", "ownership"] as const,
  impact: (projectId: string) => ["projects", projectId, "graph", "impact"] as const,
  discussions: (projectId: string, path: string) => ["projects", projectId, "graph", "discussions", path] as const,
  canvas: (projectId: string) => ["projects", projectId, "graph", "canvas"] as const,
};

// Nullable, not thrown — "no commits ingested yet" is a normal state for a
// freshly connected repo, same convention as getRepository in github-api.ts.
export async function getFileTree(projectId: string): Promise<FileTree | null> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/graph/tree`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: FileTree | null };
  return body.data;
}

export async function getFileHistory(projectId: string, path: string): Promise<FileHistoryEntry[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/graph/files/history?path=${encodeURIComponent(path)}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: FileHistoryEntry[] };
  return body.data;
}

// Nullable, not thrown — same "no commits ingested yet" convention as getFileTree.
export async function getOwnership(projectId: string): Promise<Ownership | null> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/graph/ownership`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Ownership | null };
  return body.data;
}

// Nullable, not thrown — same "no commits ingested yet" convention as getFileTree.
export async function getImpact(projectId: string): Promise<Impact | null> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/graph/impact`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Impact | null };
  return body.data;
}

export async function getDiscussions(projectId: string, path: string): Promise<DiscussionEntry[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/graph/discussions?path=${encodeURIComponent(path)}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: DiscussionEntry[] };
  return body.data;
}

// Nullable, not thrown — same "no commits ingested yet" convention as getFileTree.
export async function getGraph(projectId: string): Promise<ProjectGraph | null> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/graph/canvas`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: ProjectGraph | null };
  return body.data;
}
