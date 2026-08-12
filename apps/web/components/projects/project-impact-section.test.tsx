import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { Impact } from "@/lib/graph-api";

const { getImpact } = vi.hoisted(() => ({
  getImpact: vi.fn(),
}));
vi.mock("@/lib/graph-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/graph-api")>("@/lib/graph-api");
  return { ...actual, getImpact };
});

import { ProjectImpactSection } from "./project-impact-section";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

function renderSection() {
  return render(<ProjectImpactSection project={project} />, { wrapper: createQueryWrapper() });
}

describe("ProjectImpactSection", () => {
  beforeEach(() => {
    getImpact.mockReset();
  });

  it("shows an empty state when no commits have been ingested yet", async () => {
    getImpact.mockResolvedValue(null);
    renderSection();

    expect(await screen.findByText(/no commits ingested yet/i)).toBeInTheDocument();
  });

  it("groups entries by section and always shows the component breakdown alongside the score", async () => {
    const impact: Impact = {
      entries: [
        {
          authorName: "Ada Lovelace",
          authorEmail: "ada@example.com",
          pathPrefix: "src",
          score: 22,
          components: { churnAdjustedDiffSize: 21, hotspotProximity: 1, reviewEngagement: null },
        },
        {
          authorName: "Grace Hopper",
          authorEmail: "grace@example.com",
          pathPrefix: "docs",
          score: 8,
          components: { churnAdjustedDiffSize: 8, hotspotProximity: 0, reviewEngagement: null },
        },
      ],
    };
    getImpact.mockResolvedValue(impact);
    renderSection();

    expect(await screen.findByText("src")).toBeInTheDocument();
    expect(screen.getByText("docs")).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("score 22")).toBeInTheDocument();
    expect(screen.getByText(/Diff size: 21/)).toBeInTheDocument();
    expect(screen.getByText(/Hotspot proximity: 1/)).toBeInTheDocument();
    expect(screen.getAllByText(/Review engagement: not yet available/)).toHaveLength(2);
  });

  it("shows a real reviewEngagement number instead of the placeholder once it's non-null", async () => {
    const impact: Impact = {
      entries: [
        {
          authorName: "Ada Lovelace",
          authorEmail: "ada@example.com",
          pathPrefix: "src",
          score: 5,
          components: { churnAdjustedDiffSize: 5, hotspotProximity: 0, reviewEngagement: 3 },
        },
      ],
    };
    getImpact.mockResolvedValue(impact);
    renderSection();

    expect(await screen.findByText(/Review engagement: 3/)).toBeInTheDocument();
  });
});
