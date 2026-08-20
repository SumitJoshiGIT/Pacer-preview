"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Node,
  type Edge,
  type ReactFlowInstance
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dagre from "@dagrejs/dagre";
import { ChevronRight, File, Folder, GitBranch, MessageSquare, Search, Code2, GitCommit, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  getGraph,
  getOwnership,
  getFileHistory,
  graphKeys,
  type FileTreeEntry,
  type GraphEdge,
  type GraphSymbol,
  type OwnershipEntry,
  type FileHistoryEntry
} from "@/lib/graph-api";

// A real directory tree — one dagre pass over containment edges only
// (dir -> subdir, dir -> file, file -> category, category -> leaf), so
// siblings always land at the same rank by construction (dagre ranks by
// longest path from a root; every child of a rank-N node is rank N+1).
// Real import/uses relationships are drawn as a second, independent edge
// layer on top of these fixed positions — never fed into dagre — so they
// can freely cross the tree without perturbing its shape. This replaces an
// earlier version that positioned files by their import relationships and
// only drew directories as decoration afterward, which is what let sibling
// directories crowd/overlap each other and never guaranteed alignment.
const ROOT_SIZE = 32;
const DIR_WIDTH = 132;
const DIR_HEIGHT = 30;
const FILE_WIDTH = 196;
const FILE_HEIGHT = 34;
const CATEGORY_WIDTH = 112;
const CATEGORY_HEIGHT = 22;
const LEAF_WIDTH = 168;
const LEAF_HEIGHT = 24;
const TREE_NODESEP = 18;
const TREE_RANKSEP = 90;
const COMMIT_PREVIEW_LIMIT = 4;

interface RootNodeData extends Record<string, unknown> {
  label: string;
}

interface DirNodeData extends Record<string, unknown> {
  name: string;
  collapsed: boolean;
  fileCount: number;
  onToggle: () => void;
}

interface FileNodeData extends Record<string, unknown> {
  file: FileTreeEntry;
  expanded: boolean;
  onToggleExpand: () => void;
  emphasized: boolean;
  // Driven by the merged Explorer page's shared selectedPath state (the
  // file-tree sidebar) — a separate visual channel from `emphasized`
  // (search-filter dimming), so the two can combine (a selected file that's
  // also filtered out stays findable).
  selected: boolean;
}

interface CategoryNodeData extends Record<string, unknown> {
  label: string;
  icon: "entities" | "contributors" | "commits";
}

interface SymbolLeafData extends Record<string, unknown> {
  path: string;
  symbolName: string;
  kind: string | null;
  emphasized: boolean;
}

interface AuthorLeafData extends Record<string, unknown> {
  authorName: string | null;
  authorEmail: string | null;
  share: number;
}

interface CommitLeafData extends Record<string, unknown> {
  commitSha: string;
  authorName: string | null;
  authorEmail: string | null;
  authoredAt: string | null;
  metrics: Record<string, unknown> | null;
}

interface ViewAllLeafData extends Record<string, unknown> {
  path: string;
  label: string;
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

// Fixed hue, alpha scaled by ownership share — literal rgba, not a CSS
// color-mix()/opacity-utility: this environment's Chrome mis-renders
// color-mix(oklab, ..., transparent), which is exactly what Tailwind's
// bg-*/NN opacity utilities compile to (see project memory on the bug).
function shareColor(share: number): string {
  const alpha = 0.25 + share * 0.65;
  return `rgba(96, 165, 250, ${alpha.toFixed(2)})`;
}

const STATUS_COLOR: Record<string, string> = {
  added: "var(--success)",
  modified: "var(--warning)",
  removed: "var(--destructive)",
  renamed: "var(--muted-foreground)",
  copied: "var(--muted-foreground)",
  changed: "var(--warning)"
};

function authorKey(owner: OwnershipEntry["owners"][number]): string {
  return owner.authorEmail ?? owner.authorName ?? "unknown";
}

function initialOf(owner: OwnershipEntry["owners"][number]): string {
  const label = owner.authorName ?? owner.authorEmail ?? "?";
  return label.charAt(0).toUpperCase();
}

function formatDateTime(value: string | null): string {
  if (!value) return "Unknown date";
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

// A 'uses' edge's real endpoint is a symbol nested inside its file, not the
// file itself.
function edgeEndpointId(path: string, symbolName: string | undefined): string {
  return symbolName ? `symbol:${path}:${symbolName}` : path;
}

interface DirTreeNode {
  type: "dir";
  name: string;
  path: string;
  children: Map<string, DirTreeNode | FileTreeLeaf>;
}

interface FileTreeLeaf {
  type: "file";
  name: string;
  entry: FileTreeEntry;
}

function buildTree(files: FileTreeEntry[]): DirTreeNode {
  const root: DirTreeNode = { type: "dir", name: "", path: "", children: new Map() };
  for (const file of files) {
    const segments = file.path.split("/");
    let node = root;
    for (let i = 0; i < segments.length - 1; i++) {
      const segment = segments[i];
      const path = segments.slice(0, i + 1).join("/");
      let next = node.children.get(segment);
      if (!next || next.type !== "dir") {
        next = { type: "dir", name: segment, path, children: new Map() };
        node.children.set(segment, next);
      }
      node = next;
    }
    node.children.set(segments[segments.length - 1], { type: "file", name: segments[segments.length - 1], entry: file });
  }
  return root;
}

function countFiles(dir: DirTreeNode): number {
  let count = 0;
  for (const child of dir.children.values()) count += child.type === "file" ? 1 : countFiles(child);
  return count;
}

function sortChildren(children: Map<string, DirTreeNode | FileTreeLeaf>): (DirTreeNode | FileTreeLeaf)[] {
  return [...children.values()].sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

interface TreeCallbacks {
  onToggleDir: (path: string) => void;
  onToggleFile: (path: string) => void;
  emphasizedIds: Set<string> | null;
  selectedPath: string | null;
}

interface LayoutResult {
  nodes: Node[];
  treeEdges: Edge[];
  positionedIds: Set<string>;
}

function makeTreeEdge(source: string, target: string): Edge {
  return {
    id: `tree:${source}->${target}`,
    source,
    target,
    type: "smoothstep",
    style: { stroke: "var(--border)", strokeWidth: 1.25 },
    focusable: false,
    selectable: false
  };
}

export function layoutTree(
  files: FileTreeEntry[],
  ownershipByPath: Map<string, OwnershipEntry>,
  symbolsByPath: Map<string, GraphSymbol[]>,
  historyByPath: Map<string, FileHistoryEntry[]>,
  expandedFiles: Set<string>,
  collapsedDirs: Set<string>,
  callbacks: TreeCallbacks
): LayoutResult {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: TREE_NODESEP, ranksep: TREE_RANKSEP, marginx: 24, marginy: 24 });

  const nodes: Node[] = [];
  const treeEdges: Edge[] = [];

  g.setNode("__root__", { width: ROOT_SIZE, height: ROOT_SIZE });
  nodes.push({
    id: "__root__",
    position: { x: 0, y: 0 },
    data: { label: "repo" } satisfies RootNodeData,
    type: "rootNode",
    draggable: false,
    selectable: false,
    sourcePosition: Position.Right
  });

  function addLeaf(parentId: string, id: string, type: string, data: Record<string, unknown>) {
    g.setNode(id, { width: LEAF_WIDTH, height: LEAF_HEIGHT });
    g.setEdge(parentId, id);
    nodes.push({ id, position: { x: 0, y: 0 }, data, type, draggable: false, sourcePosition: Position.Right, targetPosition: Position.Left });
    treeEdges.push(makeTreeEdge(parentId, id));
  }

  function addCategory(filePath: string, key: CategoryNodeData["icon"], label: string, addItems: (add: (id: string, type: string, data: Record<string, unknown>) => void) => void) {
    const catId = `cat:${filePath}:${key}`;
    g.setNode(catId, { width: CATEGORY_WIDTH, height: CATEGORY_HEIGHT });
    g.setEdge(filePath, catId);
    nodes.push({
      id: catId,
      position: { x: 0, y: 0 },
      data: { label, icon: key } satisfies CategoryNodeData,
      type: "categoryNode",
      draggable: false,
      selectable: false,
      sourcePosition: Position.Right,
      targetPosition: Position.Left
    });
    treeEdges.push(makeTreeEdge(filePath, catId));
    addItems((id, type, data) => addLeaf(catId, id, type, data));
  }

  function walkFile(file: FileTreeEntry, parentId: string) {
    const expanded = expandedFiles.has(file.path);
    g.setNode(file.path, { width: FILE_WIDTH, height: FILE_HEIGHT });
    g.setEdge(parentId, file.path);
    nodes.push({
      id: file.path,
      position: { x: 0, y: 0 },
      data: {
        file,
        expanded,
        onToggleExpand: () => callbacks.onToggleFile(file.path),
        emphasized: callbacks.emphasizedIds === null || callbacks.emphasizedIds.has(file.path),
        selected: callbacks.selectedPath === file.path
      } satisfies FileNodeData,
      type: "fileNode",
      draggable: false,
      sourcePosition: Position.Right,
      targetPosition: Position.Left
    });
    treeEdges.push(makeTreeEdge(parentId, file.path));

    if (!expanded) return;

    const symbols = symbolsByPath.get(file.path) ?? [];
    if (symbols.length > 0) {
      addCategory(file.path, "entities", "Entities", (add) => {
        for (const symbol of symbols) {
          const id = edgeEndpointId(file.path, symbol.symbolName);
          add(id, "symbolLeaf", {
            path: file.path,
            symbolName: symbol.symbolName,
            kind: symbol.kind,
            emphasized: callbacks.emphasizedIds === null || callbacks.emphasizedIds.has(id)
          } satisfies SymbolLeafData);
        }
      });
    }

    const owners = ownershipByPath.get(file.path)?.owners ?? [];
    if (owners.length > 0) {
      addCategory(file.path, "contributors", "Contributors", (add) => {
        owners.forEach((owner, i) => {
          add(`author:${file.path}:${authorKey(owner)}:${i}`, "authorLeaf", {
            authorName: owner.authorName,
            authorEmail: owner.authorEmail,
            share: owner.share
          } satisfies AuthorLeafData);
        });
      });
    }

    const history = historyByPath.get(file.path) ?? [];
    if (history.length > 0) {
      addCategory(file.path, "commits", "Commits", (add) => {
        for (const commit of history.slice(0, COMMIT_PREVIEW_LIMIT)) {
          add(`commit:${file.path}:${commit.commitSha}`, "commitLeaf", {
            commitSha: commit.commitSha,
            authorName: commit.authorName,
            authorEmail: commit.authorEmail,
            authoredAt: commit.authoredAt,
            metrics: commit.metrics
          } satisfies CommitLeafData);
        }
        const label = history.length > COMMIT_PREVIEW_LIMIT ? `View all ${history.length} commits` : "View commit history";
        add(`viewall:${file.path}`, "viewAllLeaf", { path: file.path, label } satisfies ViewAllLeafData);
      });
    }
  }

  function walkDir(dir: DirTreeNode, parentId: string) {
    const dirId = dir.path ? `dir:${dir.path}` : "__root__";
    if (dir.path) {
      g.setNode(dirId, { width: DIR_WIDTH, height: DIR_HEIGHT });
      g.setEdge(parentId, dirId);
      nodes.push({
        id: dirId,
        position: { x: 0, y: 0 },
        data: {
          name: dir.name,
          collapsed: collapsedDirs.has(dir.path),
          fileCount: countFiles(dir),
          onToggle: () => callbacks.onToggleDir(dir.path)
        } satisfies DirNodeData,
        type: "dirNode",
        draggable: false,
        selectable: false,
        sourcePosition: Position.Right,
        targetPosition: Position.Left
      });
      treeEdges.push(makeTreeEdge(parentId, dirId));
      if (collapsedDirs.has(dir.path)) return;
    }
    for (const child of sortChildren(dir.children)) {
      if (child.type === "dir") walkDir(child, dirId);
      else walkFile(child.entry, dirId);
    }
  }

  const tree = buildTree(files);
  walkDir(tree, "__root__");
  dagre.layout(g);

  const positionedIds = new Set<string>();
  for (const node of nodes) {
    const n = g.node(node.id);
    node.position = { x: n.x - n.width / 2, y: n.y - n.height / 2 };
    node.style = { width: n.width, height: n.height };
    positionedIds.add(node.id);
  }

  return { nodes, treeEdges, positionedIds };
}

function buildDependencyEdges(depEdges: GraphEdge[], positionedIds: Set<string>, emphasizedIds: Set<string> | null): Edge[] {
  const seen = new Set<string>();
  const result: Edge[] = [];
  for (const edge of depEdges) {
    const source = edgeEndpointId(edge.fromPath, edge.fromSymbol);
    const target = edgeEndpointId(edge.toPath, edge.toSymbol);
    if (source === target || !positionedIds.has(source) || !positionedIds.has(target)) continue;
    const id = `dep:${source}->${target}:${edge.edgeType}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const isUses = edge.edgeType === "uses";
    const isEmphasized = emphasizedIds === null || (emphasizedIds.has(source) && emphasizedIds.has(target));
    result.push({
      id,
      source,
      target,
      label: isUses ? edge.label : undefined,
      labelStyle: { fill: "var(--muted-foreground)", fontSize: 9 },
      markerEnd: { type: MarkerType.ArrowClosed },
      style: {
        stroke: isUses ? "var(--info, #60a5fa)" : "var(--warning, #eab308)",
        strokeDasharray: "4 3",
        opacity: isEmphasized ? 0.85 : 0.12
      }
    });
  }
  return result;
}

// --- node components ---------------------------------------------------
// None of these depend on shared "hover" state — each Tooltip manages its
// own open/close via Radix, entirely local to that node instance. That's
// the fix for the flicker bug: the old design routed hover through a
// graph-level `hoveredId` state that fed the nodes/edges useMemo, so every
// hover-in/out rebuilt and re-rendered the *entire* graph.

function RootNode() {
  return (
    <div className="flex h-full w-full items-center justify-center rounded-full border border-border bg-card">
      <GitBranch className="size-4 text-muted-foreground" />
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function DirNode({ data }: { data: DirNodeData }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="flex h-full w-full cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs font-medium"
          onClick={(e) => {
            e.stopPropagation();
            data.onToggle();
          }}
        >
          <Handle type="target" position={Position.Left} />
          <ChevronRight className={`size-3 shrink-0 text-muted-foreground transition-transform ${data.collapsed ? "" : "rotate-90"}`} />
          <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{data.name}</span>
          {data.collapsed && <span className="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">{data.fileCount}</span>}
          <Handle type="source" position={Position.Right} />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top">
        {data.fileCount} file{data.fileCount === 1 ? "" : "s"} · click to {data.collapsed ? "expand" : "collapse"}
      </TooltipContent>
    </Tooltip>
  );
}

function FileNode({ data }: { data: FileNodeData }) {
  const { file } = data;
  const name = file.path.split("/").pop() ?? file.path;
  const status = typeof file.metrics?.status === "string" ? file.metrics.status : undefined;
  const additions = typeof file.metrics?.additions === "number" ? file.metrics.additions : 0;
  const deletions = typeof file.metrics?.deletions === "number" ? file.metrics.deletions : 0;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="flex h-full w-full items-center gap-1.5 rounded-md border bg-card/90 px-2 text-xs shadow-sm transition-opacity"
          style={{
            borderColor: status ? STATUS_COLOR[status] : "var(--border)",
            opacity: data.emphasized ? 1 : 0.3,
            outline: data.selected ? "2px solid var(--primary)" : undefined,
            outlineOffset: data.selected ? 1 : undefined
          }}
        >
          <Handle type="target" position={Position.Left} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onToggleExpand();
            }}
            className="shrink-0"
            title={data.expanded ? "Collapse" : "Show entities, contributors, commit history"}
          >
            <ChevronRight className={`size-3 text-muted-foreground transition-transform ${data.expanded ? "rotate-90" : ""}`} />
          </button>
          <File className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium">{name}</span>
          {file.discussionCount > 0 && <MessageSquare className="ml-auto size-3 shrink-0 text-muted-foreground" />}
          <Handle type="source" position={Position.Right} />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top">
        <div className="space-y-0.5 text-xs">
          <p className="font-medium">{file.path}</p>
          {status && (
            <p className="capitalize text-muted-foreground">
              {status} · +{additions} -{deletions}
            </p>
          )}
          {file.discussionCount > 0 && (
            <p className="text-muted-foreground">
              {file.discussionCount} discussion comment{file.discussionCount === 1 ? "" : "s"}
            </p>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

const CATEGORY_ICON = { entities: Code2, contributors: Users, commits: GitCommit };

function CategoryNode({ data }: { data: CategoryNodeData }) {
  const Icon = CATEGORY_ICON[data.icon];
  return (
    <div className="flex h-full w-full items-center gap-1 rounded border border-dashed border-border/60 px-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
      <Handle type="target" position={Position.Left} />
      <Icon className="size-2.5 shrink-0" />
      <span className="truncate">{data.label}</span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function SymbolLeafNode({ data }: { data: SymbolLeafData }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="flex h-full w-full items-center gap-1 truncate rounded bg-muted/70 px-2 text-[10px] font-medium text-foreground transition-opacity"
          style={{ opacity: data.emphasized ? 1 : 0.3 }}
        >
          <Handle type="target" position={Position.Left} />
          <Code2 className="size-2.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{data.symbolName}</span>
          <Handle type="source" position={Position.Right} />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top">
        {data.kind ?? "symbol"} {data.symbolName} · click to see {data.path.split("/").pop()}&apos;s history
      </TooltipContent>
    </Tooltip>
  );
}

function AuthorLeafNode({ data }: { data: AuthorLeafData }) {
  const label = data.authorName ?? data.authorEmail ?? "Unknown";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="flex h-full w-full items-center truncate rounded px-2 text-[10px] font-medium text-foreground" style={{ backgroundColor: shareColor(data.share) }}>
          <Handle type="target" position={Position.Left} />
          <span className="truncate">{label}</span>
          <span className="ml-auto shrink-0 tabular-nums opacity-80">{Math.round(data.share * 100)}%</span>
          <Handle type="source" position={Position.Right} />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top">
        {label} — {Math.round(data.share * 100)}% of this file
      </TooltipContent>
    </Tooltip>
  );
}

function CommitLeafNode({ data }: { data: CommitLeafData }) {
  const additions = typeof data.metrics?.additions === "number" ? data.metrics.additions : 0;
  const deletions = typeof data.metrics?.deletions === "number" ? data.metrics.deletions : 0;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="flex h-full w-full items-center gap-1.5 truncate rounded bg-muted/50 px-2 text-[10px] text-foreground">
          <Handle type="target" position={Position.Left} />
          <GitCommit className="size-2.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{data.authorName ?? data.authorEmail ?? "Unknown"}</span>
          <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{data.commitSha.slice(0, 7)}</span>
          <Handle type="source" position={Position.Right} />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top">
        <div className="space-y-0.5 text-xs">
          <p>
            {data.commitSha.slice(0, 7)} by {data.authorName ?? data.authorEmail ?? "Unknown"}
          </p>
          <p className="text-muted-foreground">
            {formatDateTime(data.authoredAt)} · +{additions} -{deletions}
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

function ViewAllLeafNode({ data }: { data: ViewAllLeafData }) {
  return (
    <div className="flex h-full w-full items-center truncate rounded border border-dashed border-border px-2 text-[10px] font-medium text-info">
      <Handle type="target" position={Position.Left} />
      <span className="truncate">{data.label} →</span>
    </div>
  );
}

const NODE_TYPES = {
  rootNode: RootNode,
  dirNode: DirNode,
  fileNode: FileNode,
  categoryNode: CategoryNode,
  symbolLeaf: SymbolLeafNode,
  authorLeaf: AuthorLeafNode,
  commitLeaf: CommitLeafNode,
  viewAllLeaf: ViewAllLeafNode
};

export function ProjectGraphCanvasSection({
  projectId,
  onSelectFile,
  selectedPath = null
}: {
  projectId: string;
  onSelectFile?: (path: string) => void;
  // Controlled — driven by ProjectExplorerSection's shared selection state
  // so the file-tree sidebar and this canvas stay linked. Optional/uncontrolled
  // uses (none currently) just get no highlight/pan behavior.
  selectedPath?: string | null;
}) {
  const router = useRouter();
  // Default: jump to the Code Graph route's commit-history view for that
  // file. Callers only need to override this when embedding the canvas
  // somewhere that isn't the merged Explorer route (not currently done).
  const handleSelectFile = onSelectFile ?? ((path: string) => router.push(`/dashboard/projects/${projectId}/graph?path=${encodeURIComponent(path)}`));

  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());
  const flowInstanceRef = useRef<ReactFlowInstance | null>(null);

  const graphQuery = useQuery({
    queryKey: graphKeys.canvas(projectId),
    queryFn: () => getGraph(projectId)
  });
  const ownershipQuery = useQuery({
    queryKey: graphKeys.ownership(projectId),
    queryFn: () => getOwnership(projectId)
  });

  const files = graphQuery.data?.nodes ?? [];
  const depEdges = graphQuery.data?.edges ?? [];
  const symbols = graphQuery.data?.symbols ?? [];

  const expandedList = [...expandedFiles];
  // One parallel query per currently-expanded file — react-query dedupes
  // and caches these, so re-expanding a file already viewed in the Code
  // Graph tab reuses that cache instead of refetching.
  const historyResults = useQueries({
    queries: expandedList.map((path) => ({
      queryKey: graphKeys.fileHistory(projectId, path),
      queryFn: () => getFileHistory(projectId, path)
    }))
  });
  const historyByPath = useMemo(() => {
    const map = new Map<string, FileHistoryEntry[]>();
    expandedList.forEach((path, i) => {
      const data = historyResults[i]?.data;
      if (data) map.set(path, data);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedFiles, historyResults]);

  const ownershipByPath = useMemo(() => {
    const map = new Map<string, OwnershipEntry>();
    for (const entry of ownershipQuery.data?.files ?? []) map.set(entry.path, entry);
    return map;
  }, [ownershipQuery.data]);

  const symbolsByPath = useMemo(() => {
    const map = new Map<string, GraphSymbol[]>();
    for (const symbol of symbols) {
      const list = map.get(symbol.path) ?? [];
      list.push(symbol);
      map.set(symbol.path, list);
    }
    return map;
  }, [symbols]);

  const emphasizedIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matched = new Set<string>();
    for (const f of files) if (f.path.toLowerCase().includes(q)) matched.add(f.path);
    for (const s of symbols) if (s.symbolName.toLowerCase().includes(q)) matched.add(edgeEndpointId(s.path, s.symbolName));
    return matched;
  }, [searchQuery, files, symbols]);

  const layout = useMemo(() => {
    if (!graphQuery.data) return null;
    return layoutTree(files, ownershipByPath, symbolsByPath, historyByPath, expandedFiles, collapsedDirs, {
      onToggleDir: (path) =>
        setCollapsedDirs((prev) => {
          const next = new Set(prev);
          if (next.has(path)) next.delete(path);
          else next.add(path);
          return next;
        }),
      onToggleFile: (path) =>
        setExpandedFiles((prev) => {
          const next = new Set(prev);
          if (next.has(path)) next.delete(path);
          else next.add(path);
          return next;
        }),
      emphasizedIds,
      selectedPath
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphQuery.data, files, ownershipByPath, symbolsByPath, historyByPath, expandedFiles, collapsedDirs, emphasizedIds, selectedPath]);

  const depFlowEdges = useMemo(
    () => (layout ? buildDependencyEdges(depEdges, layout.positionedIds, emphasizedIds) : []),
    [layout, depEdges, emphasizedIds]
  );

  // Pans/centers on the externally-selected file when it changes — e.g. a
  // click in ProjectExplorerSection's file-tree sidebar. Imperative
  // (instance ref + onInit below), not useReactFlow(), since that hook only
  // works for descendants of a <ReactFlowProvider>, and this effect runs in
  // the same component that renders <ReactFlow> itself, not a child of it.
  useEffect(() => {
    if (!selectedPath || !layout) return;
    const node = layout.nodes.find((n) => n.id === selectedPath);
    if (!node || !node.style) return;
    const width = typeof node.style.width === "number" ? node.style.width : FILE_WIDTH;
    const height = typeof node.style.height === "number" ? node.style.height : FILE_HEIGHT;
    flowInstanceRef.current?.setCenter(node.position.x + width / 2, node.position.y + height / 2, { zoom: 1, duration: 400 });
  }, [selectedPath, layout]);

  if (graphQuery.isLoading || ownershipQuery.isLoading) {
    return <div className="h-full w-full animate-pulse rounded-xl bg-muted" />;
  }

  if (!graphQuery.data || !layout || files.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No commits ingested yet. Push a commit to the connected repository to see the graph here.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <GitBranch className="size-4" />
              Connections
            </CardTitle>
            <CardDescription>
              A real directory tree — siblings share a rank, files fan out (click the chevron) into entities,
              contributors, and recent commit history. Amber dashed edges are file-level imports, blue dashed edges
              are symbol-level uses ({depEdges.length} connection{depEdges.length === 1 ? "" : "s"} extracted from
              source). Hover any node for details; click a file, symbol, or commit link to see its full history.
            </CardDescription>
          </div>
          <div className="relative w-56 shrink-0">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files…"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="min-h-0 flex-1">
        <TooltipProvider delayDuration={150}>
          <div className="h-full min-h-[420px] overflow-hidden rounded-lg border border-border">
            <ReactFlow
              nodes={layout.nodes}
              edges={[...layout.treeEdges, ...depFlowEdges]}
              nodeTypes={NODE_TYPES}
              colorMode="dark"
              fitView
              onInit={(instance) => {
                flowInstanceRef.current = instance;
              }}
              onNodeClick={(_, node) => {
                if (node.type === "fileNode") handleSelectFile((node.data as FileNodeData).file.path);
                else if (node.type === "symbolLeaf") handleSelectFile((node.data as SymbolLeafData).path);
                else if (node.type === "viewAllLeaf") handleSelectFile((node.data as ViewAllLeafData).path);
              }}
            >
              <Background />
              <Controls />
              <MiniMap pannable zoomable />
            </ReactFlow>
          </div>
        </TooltipProvider>
      </CardContent>
    </Card>
  );
}
