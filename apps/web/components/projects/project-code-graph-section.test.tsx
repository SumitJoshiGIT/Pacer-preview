import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { FileTree, FileHistoryEntry, DiscussionEntry } from "@/lib/graph-api";

const { getFileTree, getFileHistory, getDiscussions } = vi.hoisted(() => ({
  getFileTree: vi.fn(),
  getFileHistory: vi.fn(),
  getDiscussions: vi.fn(),
}));
vi.mock("@/lib/graph-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/graph-api")>("@/lib/graph-api");
  return { ...actual, getFileTree, getFileHistory, getDiscussions };
});

import { ProjectCodeGraphSection } from "./project-code-graph-section";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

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

function renderSection() {
  return render(<ProjectCodeGraphSection project={project} />, { wrapper: createQueryWrapper() });
}

describe("ProjectCodeGraphSection", () => {
  beforeEach(() => {
    getFileTree.mockReset();
    getFileHistory.mockReset();
    getDiscussions.mockReset();
    getDiscussions.mockResolvedValue([]);
  });

  it("shows an empty state when no commits have been ingested yet", async () => {
    getFileTree.mockResolvedValue(null);
    renderSection();

    expect(await screen.findByText(/no commits ingested yet/i)).toBeInTheDocument();
  });

  it("renders the file tree grouped into directories, with per-file status and diff stats", async () => {
    getFileTree.mockResolvedValue(tree);
    renderSection();

    expect(await screen.findByText("a.ts")).toBeInTheDocument();
    expect(screen.getByText("nested")).toBeInTheDocument();
    expect(screen.getByText("b.ts")).toBeInTheDocument();
    expect(screen.getByText("Modified")).toBeInTheDocument();
    expect(screen.getByText("Added")).toBeInTheDocument();
    expect(screen.getByText(/abcdef1/)).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
  });

  it("shows a prompt to select a file before any file is chosen", async () => {
    getFileTree.mockResolvedValue(tree);
    renderSection();

    expect(await screen.findByText(/select a file to see its commit history/i)).toBeInTheDocument();
  });

  it("fetches and displays commit history when a file is selected", async () => {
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
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByText("a.ts"));

    await waitFor(() => expect(getFileHistory).toHaveBeenCalledWith("p-1", "src/a.ts"));
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.getByText(/1234567/)).toBeInTheDocument();
  });

  it("shows a placeholder when the selected file has no recorded history", async () => {
    getFileTree.mockResolvedValue(tree);
    getFileHistory.mockResolvedValue([]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByText("a.ts"));

    expect(await screen.findByText(/no commit history recorded/i)).toBeInTheDocument();
  });

  it("shows a discussion-count indicator next to a file with anchored comments", async () => {
    getFileTree.mockResolvedValue(tree);
    renderSection();

    await screen.findByText("a.ts");
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("fetches and displays the anchored discussion thread when a file with comments is selected", async () => {
    getFileTree.mockResolvedValue(tree);
    getFileHistory.mockResolvedValue([]);
    const discussions: DiscussionEntry[] = [
      {
        id: "disc-1",
        source: "review_comment",
        externalId: "999",
        hunkStartLine: 10,
        hunkEndLine: 12,
        authorName: "octocat",
        authorEmail: null,
        createdAt: "2026-01-05T00:00:00.000Z",
        commitSha: "abcdef1234567890",
      },
    ];
    getDiscussions.mockResolvedValue(discussions);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByText("a.ts"));

    await waitFor(() => expect(getDiscussions).toHaveBeenCalledWith("p-1", "src/a.ts"));
    expect(await screen.findByText("octocat")).toBeInTheDocument();
    expect(screen.getByText(/line 10-12/)).toBeInTheDocument();
  });

  it("renders no discussion panel for a file with no anchored comments", async () => {
    getFileTree.mockResolvedValue(tree);
    getFileHistory.mockResolvedValue([]);
    getDiscussions.mockResolvedValue([]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByText("b.ts"));

    await waitFor(() => expect(getDiscussions).toHaveBeenCalledWith("p-1", "src/nested/b.ts"));
    expect(screen.queryByText("Discussion")).not.toBeInTheDocument();
  });
});
