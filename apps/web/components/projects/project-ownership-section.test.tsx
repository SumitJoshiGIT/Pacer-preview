import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { Ownership } from "@/lib/graph-api";

const { getOwnership } = vi.hoisted(() => ({
  getOwnership: vi.fn(),
}));
vi.mock("@/lib/graph-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/graph-api")>("@/lib/graph-api");
  return { ...actual, getOwnership };
});

import { ProjectOwnershipSection } from "./project-ownership-section";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

function renderSection() {
  return render(<ProjectOwnershipSection project={project} />, { wrapper: createQueryWrapper() });
}

describe("ProjectOwnershipSection", () => {
  beforeEach(() => {
    getOwnership.mockReset();
  });

  it("shows an empty state when no commits have been ingested yet", async () => {
    getOwnership.mockResolvedValue(null);
    renderSection();

    expect(await screen.findByText(/no commits ingested yet/i)).toBeInTheDocument();
  });

  it("renders per-file ownership shares and flags knowledge islands", async () => {
    const ownership: Ownership = {
      knowledgeIslandCount: 1,
      files: [
        {
          path: "src/a.ts",
          owners: [{ authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 1 }],
          isKnowledgeIsland: true,
        },
        {
          path: "src/b.ts",
          owners: [
            { authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 0.6 },
            { authorName: "Grace Hopper", authorEmail: "grace@example.com", share: 0.4 },
          ],
          isKnowledgeIsland: false,
        },
      ],
    };
    getOwnership.mockResolvedValue(ownership);
    renderSection();

    expect(await screen.findByText("src/a.ts")).toBeInTheDocument();
    expect(screen.getByText("src/b.ts")).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace \(100%\)/)).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace \(60%\).*Grace Hopper \(40%\)/)).toBeInTheDocument();
    expect(screen.getByText("Single owner")).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 files has a single owner/)).toBeInTheDocument();
  });

  it("scopes each owner to its own file rather than aggregating into a cross-file ranking", async () => {
    // Same author appears on two separate files — a per-person leaderboard
    // would collapse these into one ranked entry; per-file scoping keeps
    // them as two independent rows instead.
    const ownership: Ownership = {
      knowledgeIslandCount: 2,
      files: [
        { path: "src/a.ts", owners: [{ authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 1 }], isKnowledgeIsland: true },
        { path: "src/b.ts", owners: [{ authorName: "Ada Lovelace", authorEmail: "ada@example.com", share: 1 }], isKnowledgeIsland: true },
      ],
    };
    getOwnership.mockResolvedValue(ownership);
    renderSection();

    await screen.findByText("src/a.ts");
    expect(screen.getAllByText(/Ada Lovelace \(100%\)/)).toHaveLength(2);
  });
});
