---
title: 'Chapter 16: Collaboration & Impact Analytics'
description: Diff-hunk-anchored discussion threads, explainable per-author impact scoring, and knowledge-distribution views (FR-5) — market-researched design that unifies navigation, conversation, and management insight into one graph.
slug: architecture/collaboration-and-impact-analytics
---

:::note[Chapter 16 · Part IV — Product Direction]
**What you'll learn:** why FR-5 exists, how discussion threads anchor to a diff hunk instead of a whole file, how impact scores stay explainable and resistant to gaming, and why bus-factor/knowledge-distribution reuses the existing reports pipeline instead of inventing a new one. **Builds on:** [Chapter 4](/architecture/system-design/)'s graph schema and reports pipeline, [Chapter 8](/architecture/github-integration/)'s webhook ingestion, and the Code Graph feature already shipped (`GraphService`, `apps/api/src/graph/`, the dashboard's Code Graph tab).
:::

FR-5 exists because of a market gap, not a feature request: today, getting what this chapter describes means running three separate vendor products with three incompatible data models — a code-navigation tool (Sourcegraph), a discussion-on-code tool (CodeStream/Swimm), and an engineering-analytics tool (CodeScene/GitClear/Jellyfish). None of them share a graph. Aether already has the one thing none of those vendors have: a single event-driven pipeline turning live GitHub webhooks into one unified commit/file/author graph in one Postgres schema (Chapter 8). FR-5 is what it takes to extend that graph two directions — down into the conversation that produced a diff, and up into a defensible, inspectable statement of who is doing what — instead of bolting on a fourth disconnected tool.

## Why this design, not the obvious alternatives

| Category | Precedent | What it gets right | Why it's not the model to copy directly |
| --- | --- | --- | --- |
| Code navigation | Sourcegraph / Cody | Deep cross-repo search at scale | Pure navigation — zero conversation or analytics; enterprise-only, $59/user/mo |
| Engineering intelligence | LinearB, Swarmia, Jellyfish, DX | Team-level delivery metrics (DORA, cycle time) | Operates on Git/Jira metadata, never actual code content or sections |
| Behavioral code analysis | CodeScene | Hotspots, change coupling, knowledge islands, bus-factor simulation | Closest precedent for FR-3.1 — but a separate heavy tool, not integrated with navigation |
| Contribution metrics | GitClear (Diff Delta) | A componentized, inspectable score built specifically to resist gaming | The reference implementation for **explainable** — copy the *principle*, not the formula |
| Discussion-on-code | CodeStream, Swimm | Pinned team discussion to code lines, survived edits | Neither sustained a standalone category — the market folded this into plain PR comments |

The one hard constraint every one of these tools is now reacting to: **66% of developers distrust their company's productivity metrics**, and controlled studies show developers' self-reported sense of speed can diverge sharply from measured reality. The practitioner consensus is to measure systems and give context, never rank individuals — the moment a metric is believed to affect review or comp, it gets gamed and stops being useful. This is why NFR-4.1 below is not optional polish; it is the design constraint everything else in this chapter is built around.

## FR-5 at a glance

| ID | Requirement |
| --- | --- |
| FR-5.1 | Anchor PR/issue/review discussion threads to the specific diff hunk they reference, not just the file, so context survives renames and moves |
| FR-5.2 | Compute an explainable, componentized impact score per author per code area — every score must be traceable to its inputs, never a single opaque number |
| FR-5.3 | Surface bus factor / knowledge concentration ("knowledge islands") per file and directory, distinct from and prioritized over general "developer performance" scoring |
| FR-5.4 | Unify navigation, conversation, and analytics in one graph — selecting a hotspot or impact score opens directly into that file's real tree, history, and discussion thread |

(Full FR/NFR table: [Chapter 1](/orientation/what-aether-is/#functional-requirements).)

## Design 1 — Diff-hunk-anchored discussion (FR-5.1)

```sql
CREATE TABLE tree_node_discussions (   -- a conversation anchored to a code section, not just a file
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tree_node_id UUID NOT NULL REFERENCES tree_nodes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('pr_comment','issue_comment','review_comment')),
  external_id TEXT NOT NULL,           -- GitHub comment id — idempotency key on redelivery
  hunk_start_line INT,
  hunk_end_line INT,
  author_name TEXT,
  author_email TEXT,
  embedding_id TEXT REFERENCES embeddings(embedding_id), -- text itself lives in the vector store, not here
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);
CREATE INDEX discussions_by_tree_node ON tree_node_discussions (tree_node_id);
```

Same storage rule as everywhere else in the graph (Chapter 8, "Postgres graph, no raw code"): the comment *text* still only ever lives in `embeddings` via the existing FR-1.2/FR-2.2 pipeline (`source_type = 'comment' | 'review'`, already in the `embeddings` schema — Chapter 4 §5). This table adds the *structural* anchor GitHub already gives for free on review comments (`path`, `line`/`start_line`, `diff_hunk` on `pull_request_review_comment` payloads) but that `apps/worker/src/processors/github.ts`'s current comment handling discards after computing an embedding.

Resolving `tree_node_id` reuses the same `commit_tree_id` the PR's `opened`/`synchronize` event already created (Chapter 8 §Worker processing) — no new resolution logic, just one more write alongside the existing `upsertTreeNodes` call.

**Rename survival is not incidental** — it's why this design depends on work already shipped this session: `GraphService`'s file-tree reconstruction (`foldFileTree`) already tracks a file's identity across a rename via `tree_nodes.metrics.previousPath`. A discussion anchored to a `tree_node_id` rides that same identity, so a thread started on `old.ts` is still reachable after it becomes `new.ts` — for free, because it's the same graph, not a second index that has to be told about the rename separately.

## Design 2 — Explainable impact scoring (FR-5.2)

```sql
CREATE TABLE impact_scores (           -- derived, fully recomputable — never a source of truth
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  author_name TEXT,
  author_email TEXT,
  path_prefix TEXT NOT NULL,           -- file or directory scope, e.g. 'src/auth/'
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  score NUMERIC NOT NULL,
  components JSONB NOT NULL,           -- named, independently-inspectable factors — see below
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (repository_id, author_email, path_prefix, window_start, window_end)
);
```

`components` is the explainability contract, not an implementation detail — every score must decompose into at least:

| Component | Source | Why it resists gaming |
| --- | --- | --- |
| `churnAdjustedDiffSize` | `tree_nodes.metrics` (additions/deletions/changes), discounted for mechanical/generated diffs | Copy-pasted bulk changes don't inflate it the way raw line count would |
| `reviewEngagement` | `tree_node_discussions` — comments given and received | Rewards actually engaging with review, not just shipping volume |
| `hotspotProximity` | Change-coupling / distinct-author count on the touched files (Design 3) | Weights work on contested, high-stakes code above isolated low-traffic edits |

No UI surface may ever render `score` without also rendering `components` alongside it — this is enforced at the API contract level (see below), not left to the frontend's discretion.

Computation reuses the existing async reports pipeline (Chapter 4 §Step 9, `reports-jobs` queue) with a new `reports.type = 'impact_score'` — no new queue, no new worker pattern, same `queued → processing → completed → failed` state machine already designed for `bus_factor`/`debt_heatmap`.

## Design 3 — Bus factor & knowledge distribution (refines FR-3.1)

CodeScene's definition is worth adopting directly rather than reinventing: a **knowledge island** is a file/module where ≥95% of authorship traces to one person. Computing this needs no new table — it's a weighted variant of the same chronological fold `GraphService.foldFileTree` already performs (Chapter 4's `tree_nodes`, extended this session with `commit_trees.author_name`/`author_email`): instead of folding to "which path currently exists," fold to "what share of each path's current bytes trace to which author," using each diff's `additions`/`deletions` as the weight.

This computation is expensive at repo scale, so it runs through the same `reports` pipeline as `bus_factor` (already named in Chapter 4 §Step 9's worker description) — the `module_risk_snapshot` table already reserved for this in `infra/postgres/init.sql` is where the per-file/per-directory ownership percentages land.

**Sequencing note**: ship this before impact scoring. It reuses data already flowing (no new ingestion), it's the least politically risky of the three designs (nobody objects to "this module has one owner," per CodeScene's own market validation), and `/projects/{projectId}/graph/ownership` is already a named-but-unbuilt endpoint (Chapter 4 §Step 6) waiting for exactly this.

## Design 4 — Unifying navigation, conversation, and analytics (FR-5.4)

The integration point already exists and is live: `GraphService.getFileTree`/`getFileHistory` (`apps/api/src/graph/graph.service.ts`) and the dashboard's Code Graph tab (`apps/web/components/projects/project-code-graph-section.tsx`). This is the one thing no competitor product does, because Sourcegraph/CodeStream/CodeScene are three separate vendors with three separate UIs. Extending it:

- `FileTreeEntry` gains a `discussionCount` (count of `tree_node_discussions` rows for that node) so hotspots with active conversation are visually distinct in the tree without an extra click.
- `FileHistoryEntry` gains a `discussions` array, so the existing per-commit history panel shows the thread inline, not as a separate surface.
- Clicking a knowledge-island or impact-score entry (Designs 2/3) navigates to this same tree/history view, filtered to that author or path — one screen, one graph, not a handoff to a different tool.

## New/extended API surface

| Method | Path | Status | Purpose |
| --- | --- | --- | --- |
| `GET` | `/projects/{projectId}/graph/tree` | **shipped** | File tree, extend response with `discussionCount` per file (FR-5.4) |
| `GET` | `/projects/{projectId}/graph/files/history` | **shipped** | Per-file commit history, extend with inline `discussions` (FR-5.4) |
| `GET` | `/projects/{projectId}/graph/tree/{nodeId}/discussions` | new | Full discussion thread for one code section (FR-5.1) |
| `GET` | `/projects/{projectId}/graph/impact?window=` | new | Impact scores + components for a time window (FR-5.2) |
| `GET` | `/projects/{projectId}/graph/ownership` | named, unbuilt (Ch. 4) | Now concretely: knowledge-distribution/bus-factor from Design 3 (FR-3.1/FR-5.3) |

## Non-functional constraint: NFR-4.1

> Individual-level impact/contribution data must never be exposed as a cross-team leaderboard or ranking, and every score shown to a user must be traceable to its component inputs — no opaque single numbers.

This is not a UX nicety — it's the direct, cited response to the 66%-distrust data point above. It also happens to be the cheaper engineering choice: a `components` breakdown users can inspect is *why* GitClear's Diff Delta earned trust where raw commit/line counts didn't, and it's enforced structurally here (Design 2's schema), not left as a frontend convention someone could quietly drop later.

## Related docs

- [Chapter 1: What Aether Is](/orientation/what-aether-is/) — FR-5, NFR-4.1
- [Chapter 4: System Design](/architecture/system-design/) — graph schema, reports pipeline, existing `/graph/*` endpoints
- [Chapter 8: GitHub Integration](/architecture/github-integration/) — webhook → worker → graph flow this design extends
- [Chapter 9: Vector DB & LLM Integration](/architecture/vector-search-and-llm/) — where discussion text itself is embedded

---

That's the course. From here: the [Appendix](/appendix/final-report/) has the project report and ready-to-use [agent prompts](/appendix/agent-prompts/) — reference material, come back to either any time.
