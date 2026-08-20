import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { createQueryWrapper } from "@/test-utils/react-query";

const { getFileTree, getFileHistory, getDiscussions, getGraph, getOwnership } = vi.hoisted(() => ({
  getFileTree: vi.fn(),
  getFileHistory: vi.fn(),
  getDiscussions: vi.fn(),
  getGraph: vi.fn(),
  getOwnership: vi.fn(),
}));
vi.mock("@/lib/graph-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/graph-api")>("@/lib/graph-api");
  return { ...actual, getFileTree, getFileHistory, getDiscussions, getGraph, getOwnership };
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ProjectExplorerSection } from "./project-explorer-section";

const projectId = "p-1";

function renderExplorer(defaultSelectedPath: string | null = null) {
  return render(<ProjectExplorerSection projectId={projectId} defaultSelectedPath={defaultSelectedPath} />, {
    wrapper: createQueryWrapper(),
  });
}

describe("ProjectExplorerSection", () => {
  beforeEach(() => {
    getFileTree.mockReset();
    getFileHistory.mockReset();
    getDiscussions.mockReset();
    getGraph.mockReset();
    getOwnership.mockReset();
    getDiscussions.mockResolvedValue([]);
    getFileTree.mockResolvedValue(null);
    getGraph.mockResolvedValue({ nodes: [], edges: [], symbols: [] });
    getOwnership.mockResolvedValue({ files: [], knowledgeIslandCount: 0 });
  });

  it("renders both the file-tree sidebar and the graph canvas side by side", async () => {
    renderExplorer();

    expect(await screen.findByText(/see the code graph here/i)).toBeInTheDocument();
    expect(await screen.findByText(/see the graph here/i)).toBeInTheDocument();
  });

  it("seeds the initial selection from defaultSelectedPath", async () => {
    getFileTree.mockResolvedValue({
      commitSha: "abc",
      authorName: "Ada",
      authorEmail: null,
      authoredAt: null,
      files: [{ path: "src/a.ts", nodeType: "file", nodeHash: "h1", metrics: null, discussionCount: 0 }],
    });
    getFileHistory.mockResolvedValue([]);

    renderExplorer("src/a.ts");

    const row = (await screen.findByText("a.ts")).closest("button");
    expect(row).toHaveClass("bg-muted");
  });
});
