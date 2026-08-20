import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { ProjectGraph, Ownership, FileHistoryEntry, FileTreeEntry } from "@/lib/graph-api";

const { getGraph, getOwnership, getFileHistory } = vi.hoisted(() => ({
  getGraph: vi.fn(),
  getOwnership: vi.fn(),
  getFileHistory: vi.fn(),
}));
vi.mock("@/lib/graph-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/graph-api")>("@/lib/graph-api");
  return { ...actual, getGraph, getOwnership, getFileHistory };
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ProjectGraphCanvasSection, layoutTree } from "./project-graph-canvas-section";

const projectId = "p-1";

function renderSection(onSelectFile?: (path: string) => void) {
  return render(<ProjectGraphCanvasSection projectId={projectId} onSelectFile={onSelectFile} />, { wrapper: createQueryWrapper() });
}

describe("ProjectGraphCanvasSection", () => {
  beforeEach(() => {
    getGraph.mockReset();
    getOwnership.mockReset();
    getFileHistory.mockReset();
    getOwnership.mockResolvedValue({ files: [], knowledgeIslandCount: 0 });
    getFileHistory.mockResolvedValue([]);
  });

  it("shows an empty state when no commits have been ingested yet", async () => {
    getGraph.mockResolvedValue(null);
    renderSection();

    expect(await screen.findByText(/no commits ingested yet/i)).toBeInTheDocument();
  });

  it("shows an empty state when there are no files at all", async () => {
    getGraph.mockResolvedValue({ nodes: [], symbols: [], edges: [] });
    renderSection();

    expect(await screen.findByText(/no commits ingested yet/i)).toBeInTheDocument();
  });

  it("renders the directory tree and reports the extracted connection count", async () => {
    const graph: ProjectGraph = {
      nodes: [
        { path: "src/consumer.ts", nodeType: "file", nodeHash: "blob-a", metrics: null, discussionCount: 0 },
        { path: "src/helper.ts", nodeType: "file", nodeHash: "blob-b", metrics: null, discussionCount: 0 },
      ],
      symbols: [],
      edges: [{ fromPath: "src/consumer.ts", toPath: "src/helper.ts", edgeType: "imports" }],
    };
    getGraph.mockResolvedValue(graph);
    renderSection();

    expect(await screen.findByText("consumer.ts")).toBeInTheDocument();
    expect(screen.getByText("helper.ts")).toBeInTheDocument();
    expect(screen.getByText("src")).toBeInTheDocument();
    expect(screen.getByText(/1 connection extracted from source/)).toBeInTheDocument();
  });

  it("pluralizes the connection count for more than one edge", async () => {
    const graph: ProjectGraph = {
      nodes: [
        { path: "a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 },
        { path: "b.ts", nodeType: "file", nodeHash: "h2", metrics: null, discussionCount: 0 },
        { path: "c.ts", nodeType: "file", nodeHash: "h3", metrics: null, discussionCount: 0 },
      ],
      symbols: [],
      edges: [
        { fromPath: "a.ts", toPath: "b.ts", edgeType: "imports" },
        { fromPath: "a.ts", toPath: "c.ts", edgeType: "imports" },
      ],
    };
    getGraph.mockResolvedValue(graph);
    renderSection();

    expect(await screen.findByText(/2 connections extracted from source/)).toBeInTheDocument();
  });

  it("does not show entities/contributors/commits until the file is expanded", async () => {
    const graph: ProjectGraph = {
      nodes: [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }],
      symbols: [{ path: "src/a.ts", symbolName: "consumer", kind: "function", startLine: 1, endLine: 3 }],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    getOwnership.mockResolvedValue({
      knowledgeIslandCount: 1,
      files: [{ path: "src/a.ts", owners: [{ authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 1 }], isKnowledgeIsland: true }],
    });
    renderSection();
    await screen.findByText("a.ts");

    expect(screen.queryByText("consumer")).not.toBeInTheDocument();
    expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
    expect(screen.queryByText("Entities")).not.toBeInTheDocument();
  });

  it("expands a file on chevron click to reveal entities and contributors", async () => {
    const graph: ProjectGraph = {
      nodes: [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }],
      symbols: [{ path: "src/a.ts", symbolName: "consumer", kind: "function", startLine: 1, endLine: 3 }],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    getOwnership.mockResolvedValue({
      knowledgeIslandCount: 1,
      files: [{ path: "src/a.ts", owners: [{ authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 1 }], isKnowledgeIsland: true }],
    });
    renderSection();
    await screen.findByText("a.ts");

    fireEvent.click(screen.getByTitle(/show entities, contributors, commit history/i));

    expect(await screen.findByText("Entities")).toBeInTheDocument();
    expect(screen.getByText("consumer")).toBeInTheDocument();
    expect(screen.getByText("Contributors")).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
  });

  it("expands a file to show a commit-history preview and a view-all link", async () => {
    const graph: ProjectGraph = {
      nodes: [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }],
      symbols: [],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    const history: FileHistoryEntry[] = [
      { commitSha: "abc1234567", authorName: "Grace Hopper", authorEmail: "grace@example.com", authoredAt: "2026-01-01T00:00:00Z", nodeHash: "h1", metrics: { additions: 3, deletions: 1 } },
    ];
    getFileHistory.mockResolvedValue(history);
    renderSection();
    await screen.findByText("a.ts");

    fireEvent.click(screen.getByTitle(/show entities, contributors, commit history/i));

    expect(await screen.findByText("Commits")).toBeInTheDocument();
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.getByText(/view commit history/i)).toBeInTheDocument();
  });

  it("calls onSelectFile when a file node is clicked", async () => {
    const graph: ProjectGraph = {
      nodes: [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }],
      symbols: [],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    const onSelectFile = vi.fn();
    renderSection(onSelectFile);
    await screen.findByText("a.ts");

    fireEvent.click(screen.getByText("a.ts"));

    expect(onSelectFile).toHaveBeenCalledWith("src/a.ts");
  });

  it("calls onSelectFile with the containing file's path when the view-all commit link is clicked", async () => {
    const graph: ProjectGraph = {
      nodes: [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }],
      symbols: [],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    getFileHistory.mockResolvedValue([
      { commitSha: "abc1234567", authorName: "Grace Hopper", authorEmail: null, authoredAt: null, nodeHash: "h1", metrics: null },
    ]);
    const onSelectFile = vi.fn();
    renderSection(onSelectFile);
    await screen.findByText("a.ts");
    fireEvent.click(screen.getByTitle(/show entities, contributors, commit history/i));
    await screen.findByText(/view commit history/i);

    fireEvent.click(screen.getByText(/view commit history/i));

    expect(onSelectFile).toHaveBeenCalledWith("src/a.ts");
  });

  it("collapses a directory on click, hiding its files and showing a file count", async () => {
    const graph: ProjectGraph = {
      nodes: [
        { path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 },
        { path: "src/b.ts", nodeType: "file", nodeHash: "h2", metrics: null, discussionCount: 0 },
      ],
      symbols: [],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    renderSection();
    await screen.findByText("a.ts");

    fireEvent.click(screen.getByText("src"));

    expect(screen.queryByText("a.ts")).not.toBeInTheDocument();
    expect(screen.queryByText("b.ts")).not.toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("dims non-matching files when a search query is entered", async () => {
    const graph: ProjectGraph = {
      nodes: [
        { path: "src/consumer.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 },
        { path: "src/helper.ts", nodeType: "file", nodeHash: "h2", metrics: null, discussionCount: 0 },
      ],
      symbols: [],
      edges: [],
    };
    getGraph.mockResolvedValue(graph);
    renderSection();
    await screen.findByText("consumer.ts");

    fireEvent.change(screen.getByPlaceholderText(/filter files/i), { target: { value: "consumer" } });

    const consumerNode = screen.getByText("consumer.ts").closest(".rounded-md.border") as HTMLElement;
    const helperNode = screen.getByText("helper.ts").closest(".rounded-md.border") as HTMLElement;
    expect(consumerNode).toHaveStyle({ opacity: "1" });
    expect(helperNode).toHaveStyle({ opacity: "0.3" });
  });
});

function boxesOverlap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

const noopCallbacks = { onToggleDir: () => {}, onToggleFile: () => {}, emphasizedIds: null, selectedPath: null };

describe("layoutTree", () => {
  it("puts sibling top-level directories at the same rank (x position)", () => {
    const files: FileTreeEntry[] = [
      { path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 },
      { path: "docs/readme.md", nodeType: "file", nodeHash: "h2", metrics: null, discussionCount: 0 },
    ];

    const { nodes } = layoutTree(files, new Map(), new Map(), new Map(), new Set(), new Set(), noopCallbacks);

    const srcDir = nodes.find((n) => n.id === "dir:src")!;
    const docsDir = nodes.find((n) => n.id === "dir:docs")!;
    expect(srcDir.position.x).toBe(docsDir.position.x);
  });

  it("puts sibling files within the same directory at the same rank (x position)", () => {
    const files: FileTreeEntry[] = [
      { path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 },
      { path: "src/b.ts", nodeType: "file", nodeHash: "h2", metrics: null, discussionCount: 0 },
    ];

    const { nodes } = layoutTree(files, new Map(), new Map(), new Map(), new Set(), new Set(), noopCallbacks);

    const a = nodes.find((n) => n.id === "src/a.ts")!;
    const b = nodes.find((n) => n.id === "src/b.ts")!;
    expect(a.position.x).toBe(b.position.x);
  });

  it("never overlaps two sibling nodes at the same rank", () => {
    const files: FileTreeEntry[] = Array.from(
      { length: 6 },
      (_, i) => ({ path: `src/file-${i}.ts`, nodeType: "file", nodeHash: `h${i}`, metrics: null, discussionCount: 0 }) as FileTreeEntry
    );

    const { nodes } = layoutTree(files, new Map(), new Map(), new Map(), new Set(), new Set(), noopCallbacks);
    const boxes = nodes.map((n) => ({ x: n.position.x, y: n.position.y, width: (n.style as { width: number }).width, height: (n.style as { height: number }).height }));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(boxesOverlap(boxes[i], boxes[j])).toBe(false);
      }
    }
  });

  it("excludes a collapsed directory's descendants from the layout entirely", () => {
    const files: FileTreeEntry[] = [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }];

    const { nodes, positionedIds } = layoutTree(files, new Map(), new Map(), new Map(), new Set(), new Set(["src"]), noopCallbacks);

    expect(nodes.some((n) => n.id === "src/a.ts")).toBe(false);
    expect(positionedIds.has("src/a.ts")).toBe(false);
    expect(nodes.some((n) => n.id === "dir:src")).toBe(true);
  });

  it("marks only the file matching selectedPath as selected", () => {
    const files: FileTreeEntry[] = [
      { path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 },
      { path: "src/b.ts", nodeType: "file", nodeHash: "h2", metrics: null, discussionCount: 0 },
    ];

    const { nodes } = layoutTree(files, new Map(), new Map(), new Map(), new Set(), new Set(), {
      ...noopCallbacks,
      selectedPath: "src/a.ts",
    });

    const a = nodes.find((n) => n.id === "src/a.ts")!;
    const b = nodes.find((n) => n.id === "src/b.ts")!;
    expect((a.data as { selected: boolean }).selected).toBe(true);
    expect((b.data as { selected: boolean }).selected).toBe(false);
  });
});
