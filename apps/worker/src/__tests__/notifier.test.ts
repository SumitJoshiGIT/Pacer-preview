import { describe, expect, it, vi } from "vitest";
import { notifyIngestionComplete } from "../pipeline/notifier.js";

describe("notifyIngestionComplete", () => {
  it("queries recipients via the repository -> project -> org_members chain", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });

    await notifyIngestionComplete({ query } as never, {
      repositoryId: "repo-uuid-1",
      title: "New commits pushed",
      message: "1 commit pushed to acme/widgets on main."
    });

    expect(query.mock.calls[0][0]).toContain("JOIN projects p ON p.id = r.project_id");
    expect(query.mock.calls[0][0]).toContain("JOIN org_members om ON om.org_id = p.org_id");
    expect(query.mock.calls[0][1]).toEqual(["repo-uuid-1"]);
  });

  it("inserts one notifications row per recipient with the right params", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { orgId: "org-1", userId: "user-1" },
          { orgId: "org-1", userId: "user-2" }
        ]
      })
      .mockResolvedValue({});

    await notifyIngestionComplete({ query } as never, {
      repositoryId: "repo-uuid-1",
      title: "New commits pushed",
      message: "1 commit pushed to acme/widgets on main."
    });

    expect(query).toHaveBeenCalledTimes(3); // 1 recipient SELECT + 2 INSERTs
    expect(query.mock.calls[1][0]).toContain("INSERT INTO notifications");
    expect(query.mock.calls[1][0]).toContain("'info'");
    expect(query.mock.calls[1][1]).toEqual(["org-1", "user-1", "New commits pushed", "1 commit pushed to acme/widgets on main."]);
    expect(query.mock.calls[2][1]).toEqual(["org-1", "user-2", "New commits pushed", "1 commit pushed to acme/widgets on main."]);
  });

  it("issues no INSERT when there are zero recipients", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });

    await notifyIngestionComplete({ query } as never, {
      repositoryId: "repo-uuid-1",
      title: "New commits pushed",
      message: "irrelevant"
    });

    expect(query).toHaveBeenCalledTimes(1); // just the recipient SELECT
  });
});
