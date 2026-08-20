"use client";

import { useState } from "react";
import { FileTreeSidebar } from "./file-tree-sidebar";
import { ProjectGraphCanvasSection } from "./project-graph-canvas-section";

/**
 * Code Graph (file tree + history/discussions) and Graph (dependency
 * canvas) merged into one view — tree as a sidebar, canvas as the main
 * area, linked in both directions via one shared selectedPath: a tree
 * click pans/highlights the matching canvas node (ProjectGraphCanvasSection's
 * own useEffect), and a canvas node click updates the tree's selection
 * (onSelectFile, already supported by both components independently).
 */
export function ProjectExplorerSection({ projectId, defaultSelectedPath }: { projectId: string; defaultSelectedPath?: string | null }) {
  const [selectedPath, setSelectedPath] = useState<string | null>(defaultSelectedPath ?? null);

  return (
    <div className="flex h-full gap-4">
      <FileTreeSidebar projectId={projectId} className="w-80 shrink-0" selectedPath={selectedPath} onSelectFile={setSelectedPath} />
      <div className="min-w-0 flex-1">
        <ProjectGraphCanvasSection projectId={projectId} selectedPath={selectedPath} onSelectFile={setSelectedPath} />
      </div>
    </div>
  );
}
