import { describe, expect, it, vi } from "vitest";
import { RepositoryResolver } from "../pipeline/repository-resolver.js";

describe("RepositoryResolver", () => {
  it("resolves the internal UUID for a known github_repo_id", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "uuid-1" }] });
    const resolver = new RepositoryResolver({ query } as never);

    await expect(resolver.resolveRepositoryId(42)).resolves.toBe("uuid-1");
    expect(query.mock.calls[0][0]).toContain("SELECT id FROM repositories WHERE github_repo_id = $1");
    expect(query.mock.calls[0][1]).toEqual([42]);
  });

  it("returns null when no repositories row matches (repo not connected yet)", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const resolver = new RepositoryResolver({ query } as never);

    await expect(resolver.resolveRepositoryId(999)).resolves.toBeNull();
  });

  it("returns null without querying when githubRepoId is itself null", async () => {
    const query = vi.fn();
    const resolver = new RepositoryResolver({ query } as never);

    await expect(resolver.resolveRepositoryId(null)).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });
});
