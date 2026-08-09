import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { GithubRepoCandidate, IngestionEventSummary, Repository } from "@/lib/github-api";

const { getRepository, getCandidates, getEvents, getInstallUrl, addRepository, removeRepository } = vi.hoisted(() => ({
  getRepository: vi.fn(),
  getCandidates: vi.fn(),
  getEvents: vi.fn(),
  getInstallUrl: vi.fn(),
  addRepository: vi.fn(),
  removeRepository: vi.fn(),
}));
vi.mock("@/lib/github-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/github-api")>("@/lib/github-api");
  return { ...actual, getRepository, getCandidates, getEvents, getInstallUrl, addRepository, removeRepository };
});

import { ProjectGithubSection } from "./project-github-section";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

const repo: Repository = {
  id: "repo-1",
  projectId: "p-1",
  githubRepoId: "1",
  fullName: "acme/api",
  installationId: "10",
  state: "connected",
};

function renderSection() {
  return render(<ProjectGithubSection project={project} />, { wrapper: createQueryWrapper() });
}

describe("ProjectGithubSection", () => {
  beforeEach(() => {
    getRepository.mockReset();
    getCandidates.mockReset();
    getEvents.mockReset();
    getInstallUrl.mockReset();
    addRepository.mockReset();
    removeRepository.mockReset();
  });

  it("offers to connect GitHub and lists attachable candidates when no repo is connected", async () => {
    getRepository.mockResolvedValue(null);
    const candidates: GithubRepoCandidate[] = [{ githubRepoId: "2", fullName: "acme/worker", installationId: "10" }];
    getCandidates.mockResolvedValue(candidates);
    renderSection();

    expect(await screen.findByRole("button", { name: /connect github/i })).toBeInTheDocument();
    expect(await screen.findByText("acme/worker")).toBeInTheDocument();
  });

  it("shows the connected repo, its state, and recent events", async () => {
    getRepository.mockResolvedValue(repo);
    const events: IngestionEventSummary[] = [
      { id: "e-1", eventType: "push", deliveryId: "d-1", receivedAt: "2026-01-15T10:00:00.000Z" },
    ];
    getEvents.mockResolvedValue(events);
    renderSection();

    expect(await screen.findByText("acme/api")).toBeInTheDocument();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(await screen.findByText("push")).toBeInTheDocument();
  });

  it("shows a placeholder message when the connected repo has no events yet", async () => {
    getRepository.mockResolvedValue(repo);
    getEvents.mockResolvedValue([]);
    renderSection();

    expect(await screen.findByText(/no events yet/i)).toBeInTheDocument();
  });

  it("attaches a candidate repository", async () => {
    getRepository.mockResolvedValue(null);
    const candidates: GithubRepoCandidate[] = [{ githubRepoId: "2", fullName: "acme/worker", installationId: "10" }];
    getCandidates.mockResolvedValue(candidates);
    addRepository.mockResolvedValue({ ...repo, fullName: "acme/worker" });
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("acme/worker");
    await user.click(screen.getByRole("button", { name: "Attach" }));

    await waitFor(() => expect(addRepository).toHaveBeenCalledWith("p-1", candidates[0]));
  });

  it("disconnects the connected repository", async () => {
    getRepository.mockResolvedValue(repo);
    getEvents.mockResolvedValue([]);
    removeRepository.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSection();

    await screen.findByText("acme/api");
    await user.click(screen.getByRole("button", { name: /disconnect/i }));

    await waitFor(() => expect(removeRepository).toHaveBeenCalledWith("p-1"));
  });

  it("shows an error message when requesting the install URL fails", async () => {
    getRepository.mockResolvedValue(null);
    getCandidates.mockResolvedValue([]);
    getInstallUrl.mockRejectedValue(new Error("GitHub App not configured"));
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole("button", { name: /connect github/i }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });
});
