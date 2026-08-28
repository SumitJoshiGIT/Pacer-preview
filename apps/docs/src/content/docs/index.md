---
title: Pacer Documentation
description: Technical specs, architecture, and development guides for Pacer — read as a course, start to finish.
template: splash
hero:
  tagline: Codebase intelligence for ownership, debt, and developer answers
  actions:
    - text: Start with Chapter 1
      link: /pacer/orientation/what-pacer-is/
      icon: right-arrow
      variant: primary
    - text: Jump to Getting Started
      link: /pacer/orientation/getting-started/
      icon: rocket
      variant: minimal
---

## How to read this

These docs are written as one continuous course, not a reference wiki — each chapter assumes only what the ones before it already covered, and closes with a link to the next. Read them in order the first time through; come back to any single chapter later once you know where it sits.

The file tree mirrors this order on disk, too: `orientation/`, `architecture/`, `frontend/`, `working-on-pacer/`, `appendix/`, each file numbered by chapter — so browsing the repo directly (not just this rendered site) shows the same sequence.

### Part I · Orientation

| Chapter | What it covers |
| --- | --- |
| [1. What Pacer Is](orientation/what-pacer-is/) | The product, its scope, and why it exists — start here even if you're about to skip straight to code |
| [2. Getting Started](orientation/getting-started/) | A working local stack — Postgres/Redis, API, worker, web app |
| [3. Finding Your Way Around the Repo](orientation/repository-map/) | The monorepo map, so the file paths in every later chapter make sense on sight |

### Part II · Architecture — how Pacer is actually built

The heart of the course: the backend systems, end to end, then the frontend design they're built to serve.

| Chapter | What it covers |
| --- | --- |
| [4. System Design](architecture/system-design/) | The whole platform end to end — containers, data model, request flows |
| [5. Authentication](architecture/authentication/) | How a person gets in: Better Auth, session cookies, JWT bearer tokens |
| [6. Access & Inheritance](architecture/access-and-inheritance/) | How project access is composed from membership, invitations, and team grants |
| [7. Roles & Permissions](architecture/roles-and-permissions/) | The custom role catalog and permission checks built on top of Chapter 6 |
| [8. GitHub Integration](architecture/github-integration/) | Connecting repos, ingesting webhooks, the worker pipeline |
| [9. Vector DB & LLM Integration](architecture/vector-search-and-llm/) | Embeddings, retrieval, the RAG bot, and async docs generation |
| [10. Worker Architecture](architecture/worker-architecture/) | How apps/worker actually processes ingestion jobs — idempotency, the graph writer, repository resolution |
| [11. Frontend Design Strategy](frontend/design-strategy/) | The UI/UX direction `apps/web` is built toward |

### Part III · Working on Pacer

| Chapter | What it covers |
| --- | --- |
| [12. Developer Workflow](working-on-pacer/developer-workflow/) | Branching, local commands, PR checks day to day |
| [13. Testing Strategy](working-on-pacer/testing-strategy/) | What to test, where, and how CI enforces it |
| [14. Contributing](working-on-pacer/contributing/) | The TDD workflow this project expects from every change |
| [15. Code of Conduct](working-on-pacer/code-of-conduct/) | Expected behavior for anyone working in this repo |

### Part IV · Product Direction

| Chapter | What it covers |
| --- | --- |
| [16. Collaboration & Impact Analytics](architecture/collaboration-and-impact-analytics/) | Diff-hunk-anchored discussion threads, explainable per-author impact scoring, and knowledge-distribution views (FR-5) |

### Part V · Interview Prep

| Chapter | What it covers |
| --- | --- |
| [17. Interview Prep](interview-prep/interview-prep/) | The pitch, requirements, back-of-envelope estimation, architecture walkthrough, deep dives, trade-offs, bug war stories, and a Q&A bank — rehearsal material for talking about Pacer out loud |

### Appendix

| | |
| --- | --- |
| [A. Final Project Report](appendix/final-report/) | Executive summary, ownership, timeline, and evaluation criteria |
| [B. Agent Prompts](appendix/agent-prompts/) | Copy-paste prompts for mentoring and architecture work with an AI assistant |
