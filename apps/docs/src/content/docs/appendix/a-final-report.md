---
title: 'Appendix A: Final Project Report'
description: Executive summary, ownership, timeline, and evaluation criteria for Aether.
slug: appendix/final-report
---

:::note[Appendix A]
Reference material, not part of the chapter sequence — the executive summary, ownership, timeline, and evaluation criteria, in the form the project mentor sees them.
:::

Prepared for: Project Mentor  
Date: 2026-08-05

## Executive summary

Aether gives engineering teams visibility into **who knows what**, where **technical debt** concentrates, and which modules have a low **bus factor**. It combines static code analysis, developer chat, and hybrid graph + vector retrieval.

### Capabilities

- Ingest Git repositories (commits, ASTs, CODEOWNERS) and Slack/Discord channels
- Store structural relationships as a graph and conversations/docs as vectors
- Dashboard: knowledge graphs, debt heatmaps, blast radius, docs review queue
- Bot answers with citations to code and chat, reducing duplicate questions

### Users

| Audience | Outcome |
| --- | --- |
| Directors / CTOs | Risk and ownership visibility |
| Leads / seniors | Dependency audit and docs triage |
| Juniors | Faster answers and onboarding |

### Stack highlights

Next.js + TypeScript UI · Postgres + pgvector · Redis/BullMQ workers · GitHub + Slack/Discord · Docker Compose

## Team roles (4 people)

| Role | Owns |
| --- | --- |
| Project Lead | Architecture, requirements, mentor communication, delivery |
| Backend Lead | Ingestion, AST, graph/vector storage, retrieval APIs |
| Frontend Lead | Dashboard, visualizations, docs review UI |
| DevOps / Infra | Containers, CI/CD, monitoring, security hardening |

Each role owns spec, implementation, tests, and docs for their modules.

## Objectives and deliverables

**Objectives**

- Reliable Git + chat ingestion
- Hybrid graph + vector retrieval with citations
- Performant Next.js dashboard
- Slack/Discord bot demonstrator

**Deliverables**

- Working prototype (ingest → store → retrieve → UI/bot)
- Bot integration demo
- Docs: [Software Requirements](/orientation/what-aether-is/), this report, developer setup, API docs

## Scope

**In scope:** GitHub/GitLab webhooks, Slack/Discord public channels, Postgres + pgvector, Next.js + bot, Docker Compose, GitHub Actions CI.

**Out of scope (initial submission):** custom LLM training, multi-cloud automation, full multi-tenant Razorpay billing (design notes exist in [GitHub Integration](/architecture/github-integration/)).

## Module ownership

| Module | Owner |
| --- | --- |
| Ingestion and preprocessing | Backend Lead |
| Storage and retrieval | Backend Lead |
| Worker queue and processing | DevOps + Backend |
| Web dashboard | Frontend Lead |
| Bot integration | Frontend + Backend |
| CI/CD and deployment | DevOps |
| Security and access control | DevOps + Project Lead |

## Architecture (short)

```mermaid
flowchart LR
  SRC[GitHub / Slack] --> Q[Redis Queue]
  Q --> W[Workers]
  W --> DB[(Postgres + pgvector)]
  DB --> API[Retrieval API]
  API --> UI[Next.js UI]
  API --> BOT[Chat Bot]
```

1. Webhooks land on the API and are enqueued
2. Workers parse ASTs, update the graph, and embed chunks
3. Dashboard and bot query hybrid retrieval APIs

## 12-week plan

| Weeks | Focus |
| --- | --- |
| 1–2 | SRS, scaffolding, CI templates, role assignment |
| 3–5 | Git + chat ingestion, initial Postgres schema |
| 6–8 | Embeddings, retrieval APIs, UI skeleton + graphs |
| 9–10 | Bot + citation linking, docs review queue |
| 11 | Integration/load tests, security pass, staging deploy |
| 12 | Final docs, mentor demo, handover |

## Testing and ops

- Unit: parsers, normalizers, API handlers
- Integration: ingest → embed → retrieve → UI
- Load: ~500 webhooks/min; dashboard p95 &lt; 1.5s; bot first token &lt; 1.2s
- Security: token encryption, RBAC, RLS checks
- Deploy: Docker images + Compose; CI for typecheck/test/build; secrets in a managed store

## Risks

| Risk | Mitigation |
| --- | --- |
| LLM throttling | Cache common retrievals; degrade gracefully |
| PII in chat | Strip during preprocess; configurable channel allowlists |
| Single-person ownership | Reviews, pairing on critical modules, cross-training |

## Mentor evaluation checklist

- [ ] Live demo: ingest → retrieve → UI → bot
- [ ] Main branch green in CI
- [ ] Docs linked and current
- [ ] Unit, integration, and basic load results available

## References

- [Software Requirements](/orientation/what-aether-is/)
- [Repository Structure](/orientation/repository-map/)
- [GitHub Integration](/architecture/github-integration/)
- [Getting Started](/orientation/getting-started/)

---

**Next: [Appendix B: Agent Prompts](/appendix/agent-prompts/)**
