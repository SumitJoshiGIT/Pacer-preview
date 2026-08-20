import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { FileTree, FileHistoryEntry } from "@/lib/graph-api";

const { getFileTree, getFileHistory, getDiscussions } = vi.hoisted(() => ({
  getFileTree: vi.fn(),
  getFileHistory: vi.fn(),
  getDiscussions: vi.fn(),
}));
vi.mock("@/lib/graph-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/graph-api")>("@/lib/graph-api");
  return { ...actual, getFileTree, getFileHistory, getDiscussions };
});

import { FileTreeSidebar } from "./file-tree-sidebar";

const projectId = "p-1";

const tree: FileTree = {
  commitSha: "abcdef1234567890",
  authorName: "Ada Lovelace",
  authorEmail: "ada@example.com",
  authoredAt: "2026-01-15T10:00:00.000Z",
  files: [
    { path: "src/a.ts", nodeType: "file", nodeHash: "blob-a", metrics: { status: "modified", additions: 3, deletions: 1, changes: 4 }, discussionCount: 2 },
    { path: "src/nested/b.ts", nodeType: "file", nodeHash: "blob-b", metrics: { status: "added", additions: 10, deletions: 0, changes: 10 }, discussionCount: 0 },
  ],
};

function renderSidebar(selectedPath: string | null = null, onSelectFile = vi.fn()) {
  return render(<FileTreeSidebar projectId={projectId} selectedPath={selectedPath} onSelectFile={onSelectFile} />, {
    wrapper: createQueryWrapper(),
  });
}

describe("FileTreeSidebar", () => {
  beforeEach(() => {
    getFileTree.mockReset();
    getFileHistory.mockReset();
    getDiscussions.mockReset();
    getDiscussions.mockResolvedValue([]);
  });

  it("shows an empty state when no commits have been ingested yet", async () => {
    getFileTree.mockResolvedValue(null);
    renderSidebar();

    expect(await screen.findByText(/no commits ingested yet/i)).toBeInTheDocument();
  });

  it("renders the file tree grouped into directories, with per-file status and diff stats", async () => {
    getFileTree.mockResolvedValue(tree);
    renderSidebar();

    expect(await screen.findByText("a.ts")).toBeInTheDocument();
    expect(screen.getByText("nested")).toBeInTheDocument();
    expect(screen.getByText("b.ts")).toBeInTheDocument();
    expect(screen.getByText("Modified")).toBeInTheDocument();
    expect(screen.getByText("Added")).toBeInTheDocument();
    expect(screen.getByText(/abcdef1/)).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
  });

  it("does not show commit history/discussions until a file is selected (selectedPath is null)", async () => {
    getFileTree.mockResolvedValue(tree);
    renderSidebar(null);

    await screen.findByText("a.ts");
    expect(getFileHistory).not.toHaveBeenCalled();
  });

  it("calls onSelectFile when a file row is clicked", async () => {
    getFileTree.mockResolvedValue(tree);
    const onSelectFile = vi.fn();
    const user = userEvent.setup();
    renderSidebar(null, onSelectFile);

    await user.click(await screen.findByText("a.ts"));

    expect(onSelectFile).toHaveBeenCalledWith("src/a.ts");
  });

  it("fetches and displays commit history when selectedPath is set", async () => {
    getFileTree.mockResolvedValue(tree);
    const history: FileHistoryEntry[] = [
      {
        commitSha: "1234567890abcdef",
        authorName: "Grace Hopper",
        authorEmail: "grace@example.com",
        authoredAt: "2026-02-01T00:00:00.000Z",
        nodeHash: "blob-a",
        metrics: { status: "modified", additions: 3, deletions: 1, changes: 4 },
      },
    ];
    getFileHistory.mockResolvedValue(history);
    renderSidebar("src/a.ts");

    await waitFor(() => expect(getFileHistory).toHaveBeenCalledWith(projectId, "src/a.ts"));
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.getByText(/1234567/)).toBeInTheDocument();
  });

  it("shows a placeholder when the selected file has no recorded history", async () => {
    getFileTree.mockResolvedValue(tree);
    getFileHistory.mockResolvedValue([]);
    renderSidebar("src/a.ts");

    expect(await screen.findByText(/no commit history recorded for this file yet/i)).toBeInTheDocument();
  });

  it("highlights the row matching selectedPath", async () => {
    getFileTree.mockResolvedValue(tree);
    getFileHistory.mockResolvedValue([]);
    renderSidebar("src/a.ts");

    const row = (await screen.findByText("a.ts")).closest("button");
    expect(row).toHaveClass("bg-muted");
  });
});
