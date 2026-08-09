// github_repo_id and installation_id are Postgres BIGINT columns — node-pg
// returns those as strings (not JS number) to avoid precision loss above
// 2^53, so every id here is typed string, not number.

export type RepositoryState = 'connected' | 'indexing' | 'indexed' | 'live_webhook' | 'disabled' | 'error';

export interface Repository {
  id: string;
  projectId: string;
  githubRepoId: string;
  fullName: string;
  installationId: string;
  state: RepositoryState;
  headSha?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GithubRepoCandidate {
  githubRepoId: string;
  fullName: string;
  installationId: string;
}

export interface GithubInstallation {
  installationId: string;
  orgId?: string;
  accountLogin?: string;
  accountType?: string;
  availableRepos: GithubRepoCandidate[];
  createdAt?: string;
  updatedAt?: string;
}

export interface IngestionEventSummary {
  id: string;
  eventType: string;
  action?: string;
  deliveryId: string;
  repositoryFullName?: string;
  entityId?: string;
  receivedAt: string;
}
