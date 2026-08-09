import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { Project } from "@/lib/projects-api";
import type { Task } from "@/lib/tasks-api";
import type { IngestionEventSummary } from "@/lib/github-api";

const { listProjectTasks } = vi.hoisted(() => ({ listProjectTasks: vi.fn() }));
vi.mock("@/lib/tasks-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/tasks-api")>("@/lib/tasks-api");
  return { ...actual, listProjectTasks };
});

const { getEvents } = vi.hoisted(() => ({ getEvents: vi.fn() }));
vi.mock("@/lib/github-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/github-api")>("@/lib/github-api");
  return { ...actual, getEvents };
});

import { ProjectAnalyticsSection } from "./project-analytics-section";

const project: Project = { id: "p-1", orgId: "org-1", name: "API", status: "active" };

function renderSection() {
  return render(<ProjectAnalyticsSection project={project} />, { wrapper: createQueryWrapper() });
}

describe("ProjectAnalyticsSection", () => {
  beforeEach(() => {
    listProjectTasks.mockReset();
    getEvents.mockReset();
  });

  it("computes task status counts and percentages from the task list", async () => {
    const tasks: Task[] = [
      { id: "t-1", projectId: "p-1", title: "a", status: "todo" },
      { id: "t-2", projectId: "p-1", title: "b", status: "done" },
      { id: "t-3", projectId: "p-1", title: "c", status: "done" },
    ];
    listProjectTasks.mockResolvedValue(tasks);
    getEvents.mockResolvedValue([]);
    renderSection();

    expect(await screen.findByText("67% of 3 tasks")).toBeInTheDocument();
    expect(screen.getByText("33% of 3 tasks")).toBeInTheDocument();
  });

  it("shows 'No tasks yet' when the project has none", async () => {
    listProjectTasks.mockResolvedValue([]);
    getEvents.mockResolvedValue([]);
    renderSection();
    expect(await screen.findAllByText("No tasks yet")).toHaveLength(3);
  });

  it("shows a message when there are no GitHub events yet", async () => {
    listProjectTasks.mockResolvedValue([]);
    getEvents.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText(/no github events recorded yet/i)).toBeInTheDocument();
  });

  it("aggregates events by type, sorted by count descending", async () => {
    listProjectTasks.mockResolvedValue([]);
    const events: IngestionEventSummary[] = [
      { id: "1", eventType: "push", deliveryId: "d1", receivedAt: "2026-01-15T00:00:00.000Z" },
      { id: "2", eventType: "push", deliveryId: "d2", receivedAt: "2026-01-15T00:00:00.000Z" },
      { id: "3", eventType: "pull_request", deliveryId: "d3", receivedAt: "2026-01-15T00:00:00.000Z" },
    ];
    getEvents.mockResolvedValue(events);
    const { container } = renderSection();

    expect(await screen.findByText("push")).toBeInTheDocument();
    expect(screen.getByText("pull_request")).toBeInTheDocument();
    // push (2) rendered before pull_request (1)
    const text = container.textContent ?? "";
    expect(text.indexOf("push")).toBeLessThan(text.indexOf("pull_request"));
  });
});
