"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, File, Folder, GitCommit, MessageSquare, Plus, Minus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusChip, type Status } from "@/components/status-chip";
import { getDiscussions, getFileHistory, getFileTree, graphKeys, type FileTreeEntry } from "@/lib/graph-api";
import type { Project } from "@/lib/projects-api";

interface TreeDirNode {
  type: "dir";
  name: string;
  path: string;
  children: Map<string, TreeNode>;
}

interface TreeFileNode {
  type: "file";
  name: string;
  entry: FileTreeEntry;
}

type TreeNode = TreeDirNode | TreeFileNode;

// Groups the flat file list (as returned by the API, one row per
// tree_nodes entry) into a nested directory structure for rendering — pure
// client-side, no tree library needed for a hierarchy this shallow.
function buildFileTree(files: FileTreeEntry[]): TreeDirNode {
  const root: TreeDirNode = { type: "dir", name: "", path: "", children: new Map() };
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
    const fileName = segments[segments.length - 1];
    node.children.set(fileName, { type: "file", name: fileName, entry: file });
  }
  return root;
}

const STATUS_CHIP: Record<string, { status: Status; label: string }> = {
  added: { status: "success", label: "Added" },
  modified: { status: "processing", label: "Modified" },
  removed: { status: "error", label: "Removed" },
  renamed: { status: "neutral", label: "Renamed" },
  copied: { status: "neutral", label: "Copied" },
  changed: { status: "processing", label: "Changed" },
  unchanged: { status: "neutral", label: "Unchanged" }
};

function metricStatus(metrics: Record<string, unknown> | null): string | undefined {
  const status = metrics?.status;
  return typeof status === "string" ? status : undefined;
}

function DiffStats({ metrics }: { metrics: Record<string, unknown> | null }) {
  const additions = typeof metrics?.additions === "number" ? metrics.additions : 0;
  const deletions = typeof metrics?.deletions === "number" ? metrics.deletions : 0;
  if (additions === 0 && deletions === 0) return null;
  return (
    <span className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
      {additions > 0 && (
        <span className="flex items-center gap-0.5 text-success">
          <Plus className="size-3" />
          {additions}
        </span>
      )}
      {deletions > 0 && (
        <span className="flex items-center gap-0.5 text-destructive">
          <Minus className="size-3" />
          {deletions}
        </span>
      )}
    </span>
  );
}

function TreeNodeRow({
  node,
  depth,
  selectedPath,
  onSelectFile
}: {
  node: TreeNode;
  depth: number;
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);

  if (node.type === "file") {
    const status = metricStatus(node.entry.metrics);
    const chip = status ? STATUS_CHIP[status] : undefined;
    const isSelected = selectedPath === node.entry.path;
    return (
      <button
        type="button"
        onClick={() => onSelectFile(node.entry.path)}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-muted ${
          isSelected ? "bg-muted font-medium" : ""
        }`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
      >
        <File className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{node.name}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {node.entry.discussionCount > 0 && (
            <span className="flex items-center gap-0.5 text-xs text-muted-foreground" title={`${node.entry.discussionCount} discussion comment(s)`}>
              <MessageSquare className="size-3" />
              {node.entry.discussionCount}
            </span>
          )}
          <DiffStats metrics={node.entry.metrics} />
          {chip && <StatusChip status={chip.status} label={chip.label} />}
        </span>
      </button>
    );
  }

  const children = [...node.children.values()].sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div>
      {node.path !== "" && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-medium hover:bg-muted"
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
        >
          <ChevronRight className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-90" : ""}`} />
          <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{node.name}</span>
        </button>
      )}
      {expanded &&
        children.map((child) => (
          <TreeNodeRow
            key={child.type === "dir" ? child.path : child.entry.path}
            node={child}
            depth={node.path === "" ? depth : depth + 1}
            selectedPath={selectedPath}
            onSelectFile={onSelectFile}
          />
        ))}
    </div>
  );
}

function formatDateTime(value: string | null): string {
  if (!value) return "Unknown date";
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function CommitHistoryPanel({ projectId, path }: { projectId: string; path: string }) {
  const historyQuery = useQuery({
    queryKey: graphKeys.fileHistory(projectId, path),
    queryFn: () => getFileHistory(projectId, path)
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="truncate text-sm">{path}</CardTitle>
        <CardDescription>Commit history for this file.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {historyQuery.isLoading ? (
          Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-12 w-full animate-pulse rounded bg-muted" />)
        ) : !historyQuery.data || historyQuery.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No commit history recorded for this file yet.</p>
        ) : (
          historyQuery.data.map((commit) => (
            <div key={commit.commitSha} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <GitCommit className="size-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{commit.authorName ?? commit.authorEmail ?? "Unknown author"}</p>
                  <p className="text-xs text-muted-foreground">
                    {commit.commitSha.slice(0, 7)} · {formatDateTime(commit.authoredAt)}
                  </p>
                </div>
              </div>
              <DiffStats metrics={commit.metrics} />
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

function DiscussionsPanel({ projectId, path }: { projectId: string; path: string }) {
  const discussionsQuery = useQuery({
    queryKey: graphKeys.discussions(projectId, path),
    queryFn: () => getDiscussions(projectId, path)
  });

  if (discussionsQuery.isLoading || !discussionsQuery.data || discussionsQuery.data.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <MessageSquare className="size-4" />
          Discussion
        </CardTitle>
        <CardDescription>Review comments anchored to this file — FR-5.1, review_comment source only for now.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {discussionsQuery.data.map((comment) => (
          <div key={comment.id} className="rounded-md border border-border px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{comment.authorName ?? comment.authorEmail ?? "Unknown author"}</p>
              <p className="text-xs text-muted-foreground">{formatDateTime(comment.createdAt)}</p>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {comment.commitSha.slice(0, 7)}
              {comment.hunkStartLine !== null &&
                ` · line ${comment.hunkStartLine}${comment.hunkEndLine !== null && comment.hunkEndLine !== comment.hunkStartLine ? `-${comment.hunkEndLine}` : ""}`}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

interface ProjectCodeGraphSectionProps {
  project: Project;
  // Optional controlled selection, so a sibling view (the Graph canvas tab)
  // can drive which file is selected here too. Falls back to fully local
  // state when omitted, so existing standalone usage is unaffected.
  selectedPath?: string | null;
  onSelectFile?: (path: string) => void;
}

export function ProjectCodeGraphSection({ project, selectedPath: controlledPath, onSelectFile: controlledOnSelectFile }: ProjectCodeGraphSectionProps) {
  const [localSelectedPath, setLocalSelectedPath] = useState<string | null>(null);
  const selectedPath = controlledPath !== undefined ? controlledPath : localSelectedPath;
  const onSelectFile = controlledOnSelectFile ?? setLocalSelectedPath;

  const treeQuery = useQuery({
    queryKey: graphKeys.tree(project.id),
    queryFn: () => getFileTree(project.id)
  });

  const tree = useMemo(() => (treeQuery.data ? buildFileTree(treeQuery.data.files) : null), [treeQuery.data]);

  if (treeQuery.isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-96 w-full animate-pulse rounded-xl bg-muted" />
        <div className="h-96 w-full animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }

  if (!treeQuery.data || !tree) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No commits ingested yet. Push a commit to the connected repository to see the code graph here.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Files</CardTitle>
          <CardDescription>
            As of commit {treeQuery.data.commitSha.slice(0, 7)} by{" "}
            {treeQuery.data.authorName ?? treeQuery.data.authorEmail ?? "an unknown author"}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TreeNodeRow node={tree} depth={0} selectedPath={selectedPath} onSelectFile={onSelectFile} />
        </CardContent>
      </Card>

      {selectedPath ? (
        <div className="space-y-4">
          <CommitHistoryPanel projectId={project.id} path={selectedPath} />
          <DiscussionsPanel projectId={project.id} path={selectedPath} />
        </div>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Select a file to see its commit history.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
