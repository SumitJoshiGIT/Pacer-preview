# Aether — Docs Preview

This branch (`docs-preview`) is a **docs-and-specs-only snapshot** of the Aether project: no application source. It exists to give a public preview of what the app is about — architecture, requirements, and design decisions — without publishing the codebase itself.

Codebase & developer intelligence platform — ownership visibility, technical debt signals, and cited answers from code + chat.

## What's here

- `apps/docs/` — the full Starlight documentation site (source of truth; edit markdown here)
- `docs` — a symlink to `apps/docs/src/content/docs`, kept for convenience when browsing on GitHub

Everything else (the API, web app, worker, shared packages, infra) lives on `main` and is intentionally not included on this branch.

## Running the docs site locally

```bash
cd apps/docs
pnpm install
pnpm dev
```

## Live site

See the repository's GitHub Pages deployment (built from this branch via `.github/workflows/deploy.yml`).
