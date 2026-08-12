import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { GraphService, foldFileTree, foldOwnership, foldImpact } from './graph.service';
import { PG_POOL } from '../database/database.module';

describe('GraphService', () => {
  let service: GraphService;
  const query = jest.fn();

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [GraphService, { provide: PG_POOL, useValue: { query } }],
    }).compile();
    service = module.get<GraphService>(GraphService);
  });

  describe('getFileTree', () => {
    it('throws NotFoundException when no repository is connected', async () => {
      query.mockResolvedValueOnce({ rows: [] }); // repositories lookup

      await expect(service.getFileTree('project-1')).rejects.toThrow(NotFoundException);
    });

    it('returns null when the repository has no commit_trees yet', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup
      query.mockResolvedValueOnce({ rows: [] }); // header query

      const result = await service.getFileTree('project-1');

      expect(result).toBeNull();
    });

    it('returns the accumulated file tree, folded from every commit, headed by the latest commit', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup
      query.mockResolvedValueOnce({
        rows: [
          { commit_sha: 'sha-1', author_name: 'Ada Lovelace', author_email: 'ada@example.com', authored_at: '2026-01-01T00:00:00Z' },
        ],
      }); // header query
      query.mockResolvedValueOnce({
        rows: [
          {
            path: 'src/a.ts',
            node_type: 'file',
            node_hash: 'blob-a',
            metrics: { status: 'modified', additions: 1, deletions: 0, changes: 1 },
          },
          { path: 'src/b.ts', node_type: 'file', node_hash: 'blob-b', metrics: null },
        ],
      }); // history query
      query.mockResolvedValueOnce({ rows: [] }); // discussion-count query

      const result = await service.getFileTree('project-1');

      expect(result).toEqual({
        commitSha: 'sha-1',
        authorName: 'Ada Lovelace',
        authorEmail: 'ada@example.com',
        authoredAt: '2026-01-01T00:00:00Z',
        files: [
          { path: 'src/a.ts', nodeType: 'file', nodeHash: 'blob-a', metrics: { status: 'modified', additions: 1, deletions: 0, changes: 1 }, discussionCount: 0 },
          { path: 'src/b.ts', nodeType: 'file', nodeHash: 'blob-b', metrics: null, discussionCount: 0 },
        ],
      });
      expect(query.mock.calls[1][1]).toEqual(['repo-uuid']);
      expect(query.mock.calls[2][1]).toEqual(['repo-uuid']);
      expect(query.mock.calls[3][1]).toEqual(['repo-uuid']);
    });

    it('merges discussion counts into the matching file, per path', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({
        rows: [{ commit_sha: 'sha-1', author_name: 'Ada', author_email: 'ada@example.com', authored_at: '2026-01-01T00:00:00Z' }],
      });
      query.mockResolvedValueOnce({
        rows: [
          { path: 'src/a.ts', node_type: 'file', node_hash: 'blob-a', metrics: null },
          { path: 'src/b.ts', node_type: 'file', node_hash: 'blob-b', metrics: null },
        ],
      });
      query.mockResolvedValueOnce({ rows: [{ path: 'src/a.ts', count: '3' }] }); // discussion-count query

      const result = await service.getFileTree('project-1');

      expect(result?.files).toEqual([
        { path: 'src/a.ts', nodeType: 'file', nodeHash: 'blob-a', metrics: null, discussionCount: 3 },
        { path: 'src/b.ts', nodeType: 'file', nodeHash: 'blob-b', metrics: null, discussionCount: 0 },
      ]);
    });

    it('reflects the latest commit in the header even when that commit added no tree_nodes itself', async () => {
      // The exact live-data bug: a commit_tree with zero tree_nodes rows
      // (e.g. an issue/comment event, or a push whose diff produced
      // nothing) is still the most recent commit_tree, so the header must
      // reflect it — while `files` still reflects everything accumulated
      // from earlier commits, not an empty tree.
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({
        rows: [{ commit_sha: 'sha-empty', author_name: 'Lin', author_email: 'lin@example.com', authored_at: '2026-01-03T00:00:00Z' }],
      });
      query.mockResolvedValueOnce({
        rows: [{ path: 'src/a.ts', node_type: 'file', node_hash: 'blob-a', metrics: { status: 'added' } }],
      });
      query.mockResolvedValueOnce({ rows: [] }); // discussion-count query

      const result = await service.getFileTree('project-1');

      expect(result?.commitSha).toBe('sha-empty');
      expect(result?.files).toEqual([{ path: 'src/a.ts', nodeType: 'file', nodeHash: 'blob-a', metrics: { status: 'added' }, discussionCount: 0 }]);
    });
  });

  describe('foldFileTree', () => {
    it('accumulates files added across multiple commits', () => {
      const files = foldFileTree([
        { path: 'a.ts', node_type: 'file', node_hash: 'blob-a', metrics: { status: 'added' } },
        { path: 'b.ts', node_type: 'file', node_hash: 'blob-b', metrics: { status: 'added' } },
      ]);
      expect(files.map((f) => f.path)).toEqual(['a.ts', 'b.ts']);
    });

    it('removes a file when a later commit deletes it', () => {
      const files = foldFileTree([
        { path: 'a.ts', node_type: 'file', node_hash: 'blob-a', metrics: { status: 'added' } },
        { path: 'a.ts', node_type: 'file', node_hash: 'blob-a', metrics: { status: 'removed' } },
      ]);
      expect(files).toEqual([]);
    });

    it('replaces the old path with the new one on rename', () => {
      const files = foldFileTree([
        { path: 'old.ts', node_type: 'file', node_hash: 'blob-1', metrics: { status: 'added' } },
        { path: 'new.ts', node_type: 'file', node_hash: 'blob-1', metrics: { status: 'renamed', previousPath: 'old.ts' } },
      ]);
      expect(files).toEqual([{ path: 'new.ts', nodeType: 'file', nodeHash: 'blob-1', metrics: { status: 'renamed', previousPath: 'old.ts' } }]);
    });

    it('nets to present when a file is deleted then re-added in a later commit', () => {
      const files = foldFileTree([
        { path: 'a.ts', node_type: 'file', node_hash: 'blob-1', metrics: { status: 'added' } },
        { path: 'a.ts', node_type: 'file', node_hash: 'blob-1', metrics: { status: 'removed' } },
        { path: 'a.ts', node_type: 'file', node_hash: 'blob-2', metrics: { status: 'added' } },
      ]);
      expect(files).toEqual([{ path: 'a.ts', nodeType: 'file', nodeHash: 'blob-2', metrics: { status: 'added' } }]);
    });

    it('leaves the old path in place when a rename has no previousPath recorded', () => {
      const files = foldFileTree([
        { path: 'old.ts', node_type: 'file', node_hash: 'blob-1', metrics: { status: 'added' } },
        { path: 'new.ts', node_type: 'file', node_hash: 'blob-1', metrics: { status: 'renamed' } },
      ]);
      expect(files.map((f) => f.path)).toEqual(['new.ts', 'old.ts']);
    });
  });

  describe('getFileHistory', () => {
    it('throws NotFoundException when no repository is connected', async () => {
      query.mockResolvedValueOnce({ rows: [] });

      await expect(service.getFileHistory('project-1', 'src/a.ts')).rejects.toThrow(NotFoundException);
    });

    it('returns commit history for a path, ordered newest first, capped at 50', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({
        rows: [
          {
            commit_sha: 'sha-2',
            author_name: 'Grace Hopper',
            author_email: 'grace@example.com',
            authored_at: '2026-02-01T00:00:00Z',
            node_hash: 'blob-2',
            metrics: { status: 'modified', additions: 5, deletions: 1, changes: 6 },
          },
        ],
      });

      const result = await service.getFileHistory('project-1', 'src/a.ts');

      expect(result).toEqual([
        {
          commitSha: 'sha-2',
          authorName: 'Grace Hopper',
          authorEmail: 'grace@example.com',
          authoredAt: '2026-02-01T00:00:00Z',
          nodeHash: 'blob-2',
          metrics: { status: 'modified', additions: 5, deletions: 1, changes: 6 },
        },
      ]);
      expect(query.mock.calls[1][1]).toEqual(['repo-uuid', 'src/a.ts', 50]);
      expect(query.mock.calls[1][0]).toContain('ORDER BY ct.authored_at DESC NULLS LAST');
    });
  });

  describe('getDiscussions', () => {
    it('throws NotFoundException when no repository is connected', async () => {
      query.mockResolvedValueOnce({ rows: [] });

      await expect(service.getDiscussions('project-1', 'src/a.ts')).rejects.toThrow(NotFoundException);
    });

    it('returns the discussion thread for a path, newest first', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({
        rows: [
          {
            id: 'disc-1',
            source: 'review_comment',
            external_id: '999',
            hunk_start_line: 10,
            hunk_end_line: 12,
            author_name: 'octocat',
            author_email: null,
            created_at: '2026-01-05T00:00:00Z',
            commit_sha: 'sha-1',
          },
        ],
      });

      const result = await service.getDiscussions('project-1', 'src/a.ts');

      expect(result).toEqual([
        {
          id: 'disc-1',
          source: 'review_comment',
          externalId: '999',
          hunkStartLine: 10,
          hunkEndLine: 12,
          authorName: 'octocat',
          authorEmail: null,
          createdAt: '2026-01-05T00:00:00Z',
          commitSha: 'sha-1',
        },
      ]);
      expect(query.mock.calls[1][1]).toEqual(['repo-uuid', 'src/a.ts']);
      expect(query.mock.calls[1][0]).toContain('ORDER BY td.created_at DESC');
    });

    it('returns an empty array, not null, when a file has no discussions', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({ rows: [] });

      expect(await service.getDiscussions('project-1', 'src/a.ts')).toEqual([]);
    });
  });

  describe('getOwnership', () => {
    it('throws NotFoundException when no repository is connected', async () => {
      query.mockResolvedValueOnce({ rows: [] });

      await expect(service.getOwnership('project-1')).rejects.toThrow(NotFoundException);
    });

    it('returns null when the repository has no history yet', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({ rows: [] });

      const result = await service.getOwnership('project-1');

      expect(result).toBeNull();
    });

    it('folds history into per-file ownership shares and counts knowledge islands', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({
        rows: [
          {
            path: 'src/a.ts',
            node_type: 'file',
            node_hash: 'blob-a',
            metrics: { status: 'added', additions: 100 },
            author_name: 'Ada Lovelace',
            author_email: 'ada@example.com',
          },
        ],
      });

      const result = await service.getOwnership('project-1');

      expect(result).toEqual({
        files: [
          {
            path: 'src/a.ts',
            owners: [{ authorName: 'Ada Lovelace', authorEmail: 'ada@example.com', share: 1 }],
            isKnowledgeIsland: true,
          },
        ],
        knowledgeIslandCount: 1,
      });
    });
  });

  describe('foldOwnership', () => {
    const row = (overrides: Partial<Parameters<typeof foldOwnership>[0][number]>) => ({
      path: 'a.ts',
      node_type: 'file',
      node_hash: 'blob',
      metrics: { status: 'added', additions: 10 },
      author_name: null,
      author_email: null,
      ...overrides,
    });

    it('splits share proportionally to additions across authors on the same file', () => {
      const [entry] = foldOwnership([
        row({ author_name: 'Ada', author_email: 'ada@example.com', metrics: { status: 'added', additions: 90 } }),
        row({ author_name: 'Grace', author_email: 'grace@example.com', metrics: { status: 'modified', additions: 10 } }),
      ]);
      expect(entry.owners).toEqual([
        { authorName: 'Ada', authorEmail: 'ada@example.com', share: 0.9 },
        { authorName: 'Grace', authorEmail: 'grace@example.com', share: 0.1 },
      ]);
      // 90% is below the 95% knowledge-island threshold — a distinct case
      // from the getOwnership integration test above, which uses a 100%
      // single-author file to exercise the true/knowledge-island branch.
      expect(entry.isKnowledgeIsland).toBe(false);
    });

    it('is not a knowledge island when no single author reaches the 95% threshold', () => {
      const [entry] = foldOwnership([
        row({ author_name: 'Ada', author_email: 'ada@example.com', metrics: { status: 'added', additions: 60 } }),
        row({ author_name: 'Grace', author_email: 'grace@example.com', metrics: { status: 'modified', additions: 40 } }),
      ]);
      expect(entry.isKnowledgeIsland).toBe(false);
    });

    it('carries authorship weight across a rename', () => {
      const [entry] = foldOwnership([
        row({ path: 'old.ts', author_email: 'ada@example.com', metrics: { status: 'added', additions: 50 } }),
        row({ path: 'new.ts', author_email: 'ada@example.com', metrics: { status: 'renamed', previousPath: 'old.ts', additions: 0 } }),
      ]);
      expect(entry.path).toBe('new.ts');
      expect(entry.owners).toEqual([{ authorName: null, authorEmail: 'ada@example.com', share: 1 }]);
    });

    it('resets weight when a file is deleted then re-added, crediting only the new author', () => {
      const [entry] = foldOwnership([
        row({ author_email: 'ada@example.com', metrics: { status: 'added', additions: 100 } }),
        row({ author_email: 'ada@example.com', metrics: { status: 'removed' } }),
        row({ author_email: 'grace@example.com', metrics: { status: 'added', additions: 20 } }),
      ]);
      expect(entry.owners).toEqual([{ authorName: null, authorEmail: 'grace@example.com', share: 1 }]);
    });

    it('excludes files that no longer exist', () => {
      const entries = foldOwnership([
        row({ path: 'gone.ts', metrics: { status: 'added', additions: 10 } }),
        row({ path: 'gone.ts', metrics: { status: 'removed' } }),
      ]);
      expect(entries).toEqual([]);
    });
  });

  describe('getImpact', () => {
    it('throws NotFoundException when no repository is connected', async () => {
      query.mockResolvedValueOnce({ rows: [] });

      await expect(service.getImpact('project-1')).rejects.toThrow(NotFoundException);
    });

    it('returns null when the repository has no history yet', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({ rows: [] });

      expect(await service.getImpact('project-1')).toBeNull();
    });

    it('returns explainable impact entries folded from history', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] });
      query.mockResolvedValueOnce({
        rows: [
          {
            path: 'src/a.ts',
            node_type: 'file',
            node_hash: 'blob-a',
            metrics: { status: 'added', additions: 10, deletions: 2 },
            author_name: 'Ada Lovelace',
            author_email: 'ada@example.com',
          },
        ],
      });

      const result = await service.getImpact('project-1');

      expect(result).toEqual({
        entries: [
          {
            authorName: 'Ada Lovelace',
            authorEmail: 'ada@example.com',
            pathPrefix: 'src',
            score: 12,
            components: { churnAdjustedDiffSize: 12, hotspotProximity: 0, reviewEngagement: null },
          },
        ],
      });
    });
  });

  describe('foldImpact', () => {
    const row = (overrides: Partial<Parameters<typeof foldImpact>[0][number]>) => ({
      path: 'src/a.ts',
      node_type: 'file',
      node_hash: 'blob',
      metrics: { status: 'added', additions: 10, deletions: 0 },
      author_name: null,
      author_email: null,
      ...overrides,
    });

    it('sums diff size into churnAdjustedDiffSize, scoped per author and top-level directory', () => {
      const entries = foldImpact([
        row({ author_email: 'ada@example.com', metrics: { status: 'added', additions: 10, deletions: 2 } }),
        row({ path: 'src/b.ts', author_email: 'ada@example.com', metrics: { status: 'added', additions: 5, deletions: 0 } }),
      ]);
      expect(entries).toEqual([
        {
          authorName: null,
          authorEmail: 'ada@example.com',
          pathPrefix: 'src',
          score: 17,
          components: { churnAdjustedDiffSize: 17, hotspotProximity: 0, reviewEngagement: null },
        },
      ]);
    });

    it('groups top-level directory-less files under "root"', () => {
      const [entry] = foldImpact([row({ path: 'README.md', author_email: 'ada@example.com' })]);
      expect(entry.pathPrefix).toBe('root');
    });

    it('adds a hotspotProximity bonus for files with more than one owner', () => {
      const entries = foldImpact([
        row({ author_email: 'ada@example.com', metrics: { status: 'added', additions: 10, deletions: 0 } }),
        row({ author_email: 'grace@example.com', metrics: { status: 'modified', additions: 5, deletions: 0 } }),
      ]);
      // Two distinct owners on src/a.ts => hotspotProximity = 2 - 1 = 1 for each author's contribution to it.
      expect(entries.every((e) => e.components.hotspotProximity === 1)).toBe(true);
    });

    it('leaves reviewEngagement null, never a fake zero standing in for real data', () => {
      const [entry] = foldImpact([row({ author_email: 'ada@example.com' })]);
      expect(entry.components.reviewEngagement).toBeNull();
    });

    it('excludes diffs against files that no longer exist', () => {
      const entries = foldImpact([
        row({ author_email: 'ada@example.com', metrics: { status: 'added', additions: 10, deletions: 0 } }),
        row({ author_email: 'ada@example.com', metrics: { status: 'removed' } }),
      ]);
      expect(entries).toEqual([]);
    });

    it('is not sorted by score, so the response never reads as a ranking (NFR-4.1)', () => {
      const entries = foldImpact([
        row({ path: 'a-dir/x.ts', author_email: 'zzz@example.com', metrics: { status: 'added', additions: 1000, deletions: 0 } }),
        row({ path: 'b-dir/y.ts', author_email: 'aaa@example.com', metrics: { status: 'added', additions: 1, deletions: 0 } }),
      ]);
      // Alphabetical by pathPrefix, not descending by score (1000 first would imply a ranking).
      expect(entries.map((e) => e.pathPrefix)).toEqual(['a-dir', 'b-dir']);
    });
  });

  describe('getGraph', () => {
    it('throws NotFoundException when no repository is connected', async () => {
      query.mockResolvedValueOnce({ rows: [] });

      await expect(service.getGraph('project-1')).rejects.toThrow(NotFoundException);
    });

    it('returns null when getFileTree has nothing (no commits ingested yet)', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup (getFileTree)
      query.mockResolvedValueOnce({ rows: [] }); // header query — empty

      const result = await service.getGraph('project-1');

      expect(result).toBeNull();
    });

    it('returns nodes from getFileTree plus deduped edges scoped to currently-existing paths', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup (getFileTree)
      query.mockResolvedValueOnce({
        rows: [{ commit_sha: 'sha-1', author_name: 'Ada', author_email: 'ada@example.com', authored_at: '2026-01-01T00:00:00Z' }],
      }); // header
      query.mockResolvedValueOnce({
        rows: [
          { path: 'src/a.ts', node_type: 'file', node_hash: 'blob-a', metrics: null },
          { path: 'src/b.ts', node_type: 'file', node_hash: 'blob-b', metrics: null },
        ],
      }); // history
      query.mockResolvedValueOnce({ rows: [] }); // discussion counts
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup (getGraph's own)
      query.mockResolvedValueOnce({ rows: [] }); // symbols
      query.mockResolvedValueOnce({
        rows: [
          { from_path: 'src/a.ts', from_symbol: null, to_path: 'src/b.ts', to_symbol: null, edge_type: 'imports', label: null },
          { from_path: 'src/a.ts', from_symbol: null, to_path: 'src/gone.ts', to_symbol: null, edge_type: 'imports', label: null }, // stale — src/gone.ts no longer exists
        ],
      }); // edges

      const result = await service.getGraph('project-1');

      expect(result?.nodes).toEqual([
        { path: 'src/a.ts', nodeType: 'file', nodeHash: 'blob-a', metrics: null, discussionCount: 0 },
        { path: 'src/b.ts', nodeType: 'file', nodeHash: 'blob-b', metrics: null, discussionCount: 0 },
      ]);
      expect(result?.symbols).toEqual([]);
      expect(result?.edges).toEqual([{ fromPath: 'src/a.ts', toPath: 'src/b.ts', edgeType: 'imports' }]);
      expect(query.mock.calls[6][0]).toContain('DISTINCT ON (from_tn.path, from_tn.symbol_name, to_tn.path, to_tn.symbol_name, de.edge_type)');
    });

    it('includes current symbols and their uses-edges, dropping edges for symbols no longer present', async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup (getFileTree)
      query.mockResolvedValueOnce({
        rows: [{ commit_sha: 'sha-1', author_name: 'Ada', author_email: 'ada@example.com', authored_at: '2026-01-01T00:00:00Z' }],
      }); // header
      query.mockResolvedValueOnce({
        rows: [
          { path: 'src/a.ts', node_type: 'file', node_hash: 'blob-a', metrics: null },
          { path: 'src/b.ts', node_type: 'file', node_hash: 'blob-b', metrics: null },
        ],
      }); // history
      query.mockResolvedValueOnce({ rows: [] }); // discussion counts
      query.mockResolvedValueOnce({ rows: [{ id: 'repo-uuid' }] }); // repositories lookup (getGraph's own)
      query.mockResolvedValueOnce({
        rows: [
          { path: 'src/a.ts', symbol_name: 'consumer', metrics: { kind: 'function', startLine: 1, endLine: 3 } },
          { path: 'src/b.ts', symbol_name: 'helper', metrics: { kind: 'function', startLine: 1, endLine: 3 } },
        ],
      }); // symbols
      query.mockResolvedValueOnce({
        rows: [
          {
            from_path: 'src/a.ts',
            from_symbol: 'consumer',
            to_path: 'src/b.ts',
            to_symbol: 'helper',
            edge_type: 'uses',
            label: 'helper',
          },
          {
            // stale: 'gone' is no longer in the symbols list above
            from_path: 'src/a.ts',
            from_symbol: 'consumer',
            to_path: 'src/b.ts',
            to_symbol: 'gone',
            edge_type: 'uses',
            label: 'gone',
          },
        ],
      }); // edges

      const result = await service.getGraph('project-1');

      expect(result?.symbols).toEqual([
        { path: 'src/a.ts', symbolName: 'consumer', kind: 'function', startLine: 1, endLine: 3 },
        { path: 'src/b.ts', symbolName: 'helper', kind: 'function', startLine: 1, endLine: 3 },
      ]);
      expect(result?.edges).toEqual([
        { fromPath: 'src/a.ts', toPath: 'src/b.ts', edgeType: 'uses', fromSymbol: 'consumer', toSymbol: 'helper', label: 'helper' },
      ]);
    });
  });
});
