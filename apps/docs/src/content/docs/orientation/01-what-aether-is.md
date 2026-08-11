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
| RAG | Retrieval-augmented generation |
| RBAC | Role-based access control |
| Knowledge decay | Loss of system understanding from stale docs or turnover |

## Related docs

- [GitHub Integration](/architecture/github-integration/) — FR1 data flow in depth
- [Repository Map](/orientation/repository-map/) — monorepo layout
- [Final Project Report](/appendix/final-report/) — timeline and ownership

---

**Continue to [Chapter 2: Getting Started](/orientation/getting-started/)** — get the requirements above running locally.
