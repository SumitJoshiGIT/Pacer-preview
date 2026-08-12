---
title: 'Chapter 1: What Aether Is'
description: Product scope, functional requirements, NFRs, and stack for Aether.
slug: orientation/what-aether-is
---

:::note[Chapter 1 · Part I — Orientation]
**What you'll learn:** what Aether does, who it's for, and the requirements every later chapter's design decisions trace back to. No prerequisites — this is where the course starts.
:::

Aether is a Codebase & Developer Intelligence platform. It connects GitHub (and later GitLab), Slack/Discord, and a hybrid graph + vector store so teams can see ownership risk, technical debt hotspots, and answer codebase questions with citations.

## Platform shape

```mermaid
flowchart TB
  subgraph sources [External sources]
    GH[GitHub / GitLab]
    CHAT[Slack / Discord]
  end

  subgraph platform [Aether]
    ING[Ingestion API + Workers]
    STORE[(Postgres + pgvector)]
    API[Retrieval APIs]
    UI[Next.js Dashboard]
    BOT[Slack / Discord Bot]
  end

  GH --> ING
  CHAT --> ING
  ING --> STORE
  STORE --> API
  API --> UI
  API --> BOT
```

## Users

| Role | Needs |
| --- | --- |
| Engineering directors / CTOs | Bus-factor risk, debt heatmaps, strategic visibility |
| Tech leads / senior engineers | Blast radius, dependency audit, docs review queue |
| Junior engineers | Fast answers from bot with links to code and chat |

## Functional requirements

### Ingestion and event processing

| ID | Requirement |
| --- | --- |
| FR-1.1 | Ingest GitHub `push` / `pull_request` (and related) events; keep AST / tree state current via Tree-sitter |
| FR-1.2 | Ingest public Slack/Discord channels; strip PII and filter noise before embedding |
| FR-1.3 | Enqueue payloads on Redis + BullMQ so spikes do not drop events |

### Hybrid graph + vector storage

| ID | Requirement |
| --- | --- |
| FR-2.1 | Model files, symbols, dependencies, and ownership as graph nodes/edges in Postgres |
| FR-2.2 | Chunk and embed docs/chat into `pgvector` for hybrid semantic search |

### Dashboard

| ID | Requirement |
| --- | --- |
| FR-3.1 | Interactive ownership / bus-factor graph (React Flow or D3) |
| FR-3.2 | Technical debt heatmap (churn vs support volume) |
| FR-3.3 | Blast-radius view for a selected module |
| FR-3.4 | AI docs review queue (approve / edit / reject before permanent index) |

### Knowledge bot

| ID | Requirement |
| --- | --- |
| FR-4.1 | Answer channel questions with hybrid retrieval and citations to messages + code |

### Collaboration & impact analytics

Market-researched, not speculative — see [Chapter 16](/architecture/collaboration-and-impact-analytics/) for the competitive research (Sourcegraph, CodeScene, GitClear, LinearB/Swarmia/Jellyfish/DX, CodeStream/Swimm) this group is derived from.

| ID | Requirement |
| --- | --- |
| FR-5.1 | Anchor PR/issue/review discussion threads to the specific diff hunk they reference, not just the file, so context survives renames and moves |
| FR-5.2 | Compute an explainable, componentized impact score per author per code area — every score must be traceable to its inputs, never a single opaque number |
| FR-5.3 | Surface bus factor / knowledge concentration ("knowledge islands") per file and directory, distinct from and prioritized over general "developer performance" scoring |
| FR-5.4 | Unify navigation, conversation, and analytics in one graph — selecting a hotspot or impact score opens directly into that file's real tree, history, and discussion thread |

## Non-functional requirements

| ID | Target |
| --- | --- |
| NFR-1.1 | Dashboard p95 load + graph render &lt; 1.5s |
| NFR-1.2 | Bot first token &lt; 1.2s |
| NFR-1.3 | Workers sustain ~500 webhooks/min without memory degradation |
| NFR-2.1 | RBAC (Admin / Lead / Developer) with RLS |
| NFR-2.2 | Strict multi-tenant isolation |
| NFR-2.3 | Encrypt OAuth tokens at rest (AES-256) |
| NFR-3.1 | Full stack runnable via Docker Compose |
| NFR-3.2 | On LLM failure, fall back to cached retrieval; never drop webhooks |
| NFR-4.1 | Individual-level impact/contribution data is never exposed as a cross-team leaderboard or ranking, and every score shown to a user must be traceable to its component inputs — no opaque single numbers |

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Web | Next.js App Router, TypeScript, Tailwind, shadcn/ui | Fast SSR UI, strong ecosystem |
| Viz | React Flow, D3, Recharts | Interactive graphs and heatmaps |
| API + workers | Node.js TypeScript, BullMQ | One language across services |
| Database | PostgreSQL + pgvector | Relational + vector in one transactional store |
| Integrations | GitHub App/OAuth, Slack Bolt, RazorPay | Native platform + billing |

## Glossary

| Term | Meaning |
| --- | --- |
| AST | Abstract syntax tree of source |
| Bus factor | Minimum people who must leave before a module stalls |
| Knowledge island | A file/module where ≥95% of authorship traces to one person |
| Diff hunk | A contiguous block of changed lines within a file's diff — the anchor unit for FR-5.1 |
| RAG | Retrieval-augmented generation |
| RBAC | Role-based access control |
| Knowledge decay | Loss of system understanding from stale docs or turnover |

## Related docs

- [GitHub Integration](/architecture/github-integration/) — FR1 data flow in depth
- [Collaboration & Impact Analytics](/architecture/collaboration-and-impact-analytics/) — FR5 design in depth
- [Repository Map](/orientation/repository-map/) — monorepo layout
- [Final Project Report](/appendix/final-report/) — timeline and ownership

---

**Continue to [Chapter 2: Getting Started](/orientation/getting-started/)** — get the requirements above running locally.
