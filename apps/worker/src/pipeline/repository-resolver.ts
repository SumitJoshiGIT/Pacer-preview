import type { Pool } from "pg";

/**
 * Resolves GitHub's numeric repo id (IngestionJob.repositoryId) to the
 * internal repositories.id UUID that commit_trees.repository_id and
 * embeddings.repo_id actually reference. Read-only: the worker never
 * creates a `repositories` row itself — that only happens via the
 * product's own connect-a-repo flow (apps/api GithubService), which is
 * the only place with the required project_id.
 */
export class RepositoryResolver {
  constructor(private readonly pool: Pool) {}

  /**
   * Returns null both when githubRepoId itself is null (some
   * installation-scoped payloads carry no repo id at all) and when no
   * repositories row matches yet (repo not connected to a project) —
   * callers should treat either as "skip this job", not an error.
   */
  async resolveRepositoryId(githubRepoId: number | null): Promise<string | null> {
    if (githubRepoId === null) {
      return null;
    }
    const result = await this.pool.query<{ id: string }>(
      `SELECT id FROM repositories WHERE github_repo_id = $1`,
      [githubRepoId]
    );
    return result.rows[0]?.id ?? null;
  }
}
