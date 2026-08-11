---
title: 'Chapter 5: Authentication'
description: The auth flow between apps/web, apps/api, Better Auth, and Google/GitHub — session cookies, JWT bearer tokens, and how they bridge.
slug: architecture/authentication
---

:::note[Chapter 5 · Part II — Architecture]
**What you'll learn:** how a person actually gets into Aether — Better Auth, session cookies, and the JWT bearer tokens every other authenticated request in this course depends on. **Builds on:** [Chapter 4](/architecture/system-design/)'s container map.
:::

Aether's identity and authorization layer is owned entirely by [Better Auth](https://www.better-auth.com), mounted inside `apps/api` at `/api/v1/auth/*` — see `apps/api/src/auth/better-auth.instance.ts`. This document covers both the backend and the `apps/web` frontend integration, all of which is built and verified.

## Two mechanisms, one reason

There are two separate credential types in play, because they solve two different problems:

| Mechanism | Owned by | Protects | Carried as |
| --- | --- | --- | --- |
| Session | Better Auth | Better Auth's own routes (`sign-in`, `get-session`, `sign-out`, ...) | httpOnly cookie, set automatically on sign-in |
| JWT | `JwtAuthGuard` (custom, `apps/api/src/auth/guards/jwt-auth.guard.ts`) | Every business route (`/api/v1/projects`, `/api/v1/orgs`, `/api/v1/tasks`, ...) | `Authorization: Bearer <jwt>` header |

Better Auth's session cookie is the natural mechanism for its own sign-in/sign-out flow. But `openapi.yaml` already committed this API to `bearerFormat: JWT` for every other route, and a self-contained, JWKS-verifiable JWT means any service (the API today, potentially the worker later) can verify a caller's identity without a database round trip to Better Auth's session store. So the frontend authenticates once (session), then exchanges that session for a JWT whenever it needs to call the rest of the API.

## Actors

```mermaid
flowchart LR
  WEB["apps/web (Next.js)\nbetter-auth/react client"]
  API["apps/api\nBetter Auth mounted at /api/v1/auth/*"]
  GUARD["JwtAuthGuard\nverifies JWT via JWKS"]
  BIZ["Business routes\n/api/v1/projects, /orgs, /tasks, ..."]
  PG[(Postgres\nusers / sessions / accounts / verifications / jwks)]
  GOOGLE["Google OAuth"]
  GITHUB["GitHub OAuth"]

  WEB -->|sign-in / sign-up| API
  WEB -->|Bearer JWT| GUARD --> BIZ
  API <--> PG
  API <-->|authorization code exchange| GOOGLE
  API <-->|authorization code exchange| GITHUB
```

## Flow 1 — Email/password sign-up

Verified live against a real Postgres during development — this exact sequence returns a real user and creates matching `users` + `accounts` rows.

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant BA as Better Auth (/api/v1/auth)
  participant PG as Postgres

  FE->>BA: POST /sign-up/email {name, email, password}
  BA->>PG: INSERT users (id, name, email, email_verified=false)
  BA->>PG: INSERT accounts (provider_id='credential', password=<hashed>)
  BA->>PG: INSERT sessions (token, expires_at)
  BA-->>FE: 200 {token, user} + Set-Cookie (session)
```

`POST /sign-in/email` follows the same shape without the two `INSERT`s — it verifies the `accounts` row where `provider_id = 'credential'` and issues a new session.

## Flow 2 — OAuth sign-in (Google / GitHub)

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant BA as Better Auth
  participant P as Google / GitHub
  participant PG as Postgres

  FE->>BA: GET or POST /sign-in/social {provider}
  BA-->>FE: 302 redirect to provider consent screen
  FE->>P: user authorizes
  P-->>BA: redirect to /callback/:provider?code=...
  BA->>P: exchange code for tokens
  BA->>PG: upsert users row (by email) + accounts row (provider_id='google'|'github')
  BA-->>FE: redirect back to app + Set-Cookie (session)
```

The redirect URI registered on each provider's OAuth app **must** exactly match `{WEB_ORIGIN}/api/v1/auth/callback/{provider}` — e.g. `http://localhost:3000/api/v1/auth/callback/github` locally, or `https://your-web-app.vercel.app/api/v1/auth/callback/github` in production. That's `apps/web`'s origin, not `apps/api`'s: `apps/web/next.config.ts` proxies `/api/v1/auth/*` through to `apps/api` server-side (see "Configuration" below for why), so from the provider's point of view — and Better Auth's own, since `better-auth.instance.ts` derives its `baseURL` from `WEB_ORIGIN` — that's where these routes live. Better Auth builds this URI itself (there's no separate callback URL env var to keep in sync), but the same URI still has to be registered by hand on the GitHub OAuth App / Google Cloud Console side, since Better Auth has no way to do that for you.

Because `accounts` is keyed on `(provider_id, account_id)` rather than columns on `users`, a person can hold a password *and* a Google link *and* a GitHub link simultaneously — signing in with any of them resolves to the same `users` row by email.

## Flow 3 — Calling a protected business route

Implemented in `apps/web/lib/api-client.ts`'s `apiFetch` wrapper.

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant BA as Better Auth
  participant G as JwtAuthGuard
  participant BIZ as Business route (e.g. /api/v1/projects)

  Note over FE,BA: Already has a session cookie from Flow 1 or 2
  FE->>BA: GET /api/v1/auth/token (credentials: include)
  BA-->>FE: 200 {token: <jwt>}
  FE->>BIZ: GET /api/v1/projects\nAuthorization: Bearer <jwt>
  BIZ->>G: canActivate()
  G->>BA: fetch JWKS (/api/v1/auth/jwks), cached
  G-->>BIZ: verified — request.user = JWT payload
  BIZ-->>FE: 200 {...}
```

`GET /api/v1/auth/token` requires an active session and returns a fresh, short-lived JWT in the response body. (Better Auth also attaches the same token as a `set-auth-jwt` response header on every `get-session` call, for callers that don't want a separate request — the explicit `/token` call is simpler to build against.)

## Route reference

All under `/api/v1/auth`, mounted outside Nest's own routing (raw Express middleware — `JwtAuthGuard` never sees these). Pulled directly from the installed `better-auth` package's route definitions, not documentation:

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/sign-up/email` | Register with email/password |
| POST | `/sign-in/email` | Log in with email/password |
| POST | `/sign-in/social` | Start Google/GitHub sign-in |
| GET, POST | `/callback/:id` | OAuth callback (`:id` = `google` \| `github`) |
| POST | `/sign-out` | Invalidate current session |
| GET, POST | `/get-session` | Fetch current session |
| GET | `/list-sessions` / POST `/revoke-session(s)` / `/revoke-other-sessions` | Session management |
| GET | `/list-accounts` | Linked providers for the current user |
| POST | `/link-social` / `/unlink-account` | Add/remove a linked provider |
| POST | `/update-user` / `/change-password` / `/change-email` | Profile management |
| POST | `/request-password-reset` / `/reset-password` | Password reset |
| POST | `/send-verification-email`, GET `/verify-email` | Email verification |
| GET | `/token` | Issue a JWT for the current session |
| GET | `/jwks` | Public keys — what `JwtAuthGuard` verifies against |

Note: none of these are reachable by typing the URL into a browser except the `GET`-only ones (`/jwks`, `/get-session`, `/ok`, ...) — browser navigation only sends `GET`, and most of this table is `POST`.

## Data model

Four tables owned by Better Auth in `infra/postgres/init.sql`, deliberately renamed/remapped to this project's snake_case + plural convention via `modelName`/`fields` config in `better-auth.instance.ts` — **except `jwks`**, which keeps Better Auth's default quoted camelCase columns (`"publicKey"`, `"privateKey"`, ...), because the `jwt()` plugin's queries reference those names directly and ignore the same remapping mechanism the other three tables use (verified empirically, not documented anywhere).

| Table | Purpose |
| --- | --- |
| `users` | One row per person. `id` is a real `UUID` (`generateId: false`), matching every other table's foreign keys. |
| `sessions` | Active logins. |
| `accounts` | One row per linked credential (`provider_id`: `credential` \| `google` \| `github`) — not columns on `users`. |
| `verifications` | Email verification / password reset tokens. |
| `jwks` | Signing key pairs behind `/jwks`. |

## Configuration

| Variable | Used for |
| --- | --- |
| `BETTER_AUTH_SECRET` | Signing secret. Generate with `openssl rand -base64 32`. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_SECRET` | Google OAuth app credentials. Redirect URI is derived from `WEB_ORIGIN`, not a separate var — see Flow 2 above. |
| `GITHUB_CLIENT_ID` / `GITHUB_SECRET` | Credentials for a plain **GitHub OAuth App**, used only for this login flow. Deliberately separate from `GITHUB_APP_ID` / `GITHUB_APP_SECRET` in `apps/api/.env` — those belong to the **GitHub App** used for repository integration ([GitHub Integration](/architecture/github-integration/)), an unrelated credential pair issued by a different kind of GitHub application (its client ID has an `Iv23li…` prefix vs. an OAuth App's `Ov23li…`). Mixing the two up is an easy mistake since GitHub Apps can technically also serve OAuth logins — but they're kept as two separate registered apps here so the repository-integration app's permissions and callback stay unrelated to user sign-in. |
| `API_BASE_URL` | The API's own real address — used only for `jwksUrl`'s self-fetch (`JwtAuthGuard` verifying a bearer token against Better Auth's own JWKS endpoint), a direct server-to-server call that doesn't go through `apps/web`'s proxy. No longer what Better Auth's public `baseURL` derives from — see `WEB_ORIGIN` below. |
| `WEB_ORIGIN` | Passed to `trustedOrigins`, and now also what Better Auth's own `baseURL` derives from (OAuth `redirect_uri`, cookie scoping). `apps/web` and `apps/api` are different registrable domains in production (`vercel.app` vs `onrender.com`), which makes any cookie `apps/api` sets directly a cross-site cookie from the browser's perspective — unreliable to keep across an OAuth provider round trip, and worse across a plain `fetch()` afterward (see `.dev/errors-frontend-auth-integration.md` #11 for the live debugging trail). `apps/web/next.config.ts` proxies `/api/v1/auth/*` through to `apps/api` server-side instead, so every cookie Better Auth sets ends up first-party to `apps/web`'s own domain. |
| `POSTGRES_URL` | `localhost` when running the API locally, `postgres` (the Compose service name) when the API itself runs in a container — see [System Design](/architecture/system-design/) and `docker-compose.yml`'s per-service `environment:` override. |

`apps/web`'s own `API_ORIGIN` env var (server-side only, not `NEXT_PUBLIC_`) is the other half of this — it's what `next.config.ts`'s rewrite forwards `/api/v1/auth/*` to. Same value as `apps/api`'s `API_BASE_URL`, kept as a separate var since one is inlined into the client bundle (`NEXT_PUBLIC_API_URL`, still used directly for Bearer-authenticated business routes, which aren't cookie-based and have no need for the proxy) and the other must never be.

## Frontend integration

`apps/web/lib/auth-client.ts` wraps Better Auth's React client:

```ts
// apps/web/lib/auth-client.ts
import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  // Relative, not apps/api's absolute URL — resolves against whatever
  // origin the page itself is served from, and next.config.ts's rewrite
  // proxies it through to apps/api server-side.
  baseURL: "/api/v1/auth",
  plugins: [magicLinkClient()],
});
```

- Sign-in/sign-up: `authClient.signIn.email(...)`, `authClient.signIn.social({ provider, callbackURL })` — see `apps/web/components/social-auth-buttons.tsx`, `apps/web/app/login/page.tsx`, `apps/web/app/signup/page.tsx`.
- `callbackURL` (the post-auth landing page, e.g. `/dashboard`) is built from `window.location.origin` at click time, not an env var — it must be absolute because Better Auth resolves a relative `callbackURL` against its own `baseURL` (`WEB_ORIGIN`, since the proxy above), not necessarily wherever the browser happened to be when this was called.
- Magic link: `apps/web/components/magic-link-form.tsx`, via the `magicLinkClient()` plugin above.
- Linked-provider management: `apps/web/components/settings/connected-accounts-section.tsx`.
- Calling business routes uses the session→JWT bridge from Flow 3 — `apps/web/lib/api-client.ts`'s `apiFetch` wrapper calls `/token` (also through the same relative-path proxy, since this call carries the session cookie) and attaches the result as `Authorization: Bearer`, caching it in memory (not `localStorage`, to keep it out of reach of an XSS bug) and refetching once on a 401. Every other route `apiFetch` calls goes straight to `NEXT_PUBLIC_API_URL` (apps/api directly), unproxied — Bearer JWTs aren't cookie-based and have nothing to gain from the proxy.

## Known gotchas

Hard-won during initial setup — worth reading before touching this again:

- **Each app owns its own `.env`, not a shared one.** `apps/api/.env`, `apps/web/.env`, and `apps/worker/.env` each hold only the vars that app's own code reads. `main.ts` and `apps/worker/src/index.ts` load theirs via dotenv's default cwd-relative lookup, which works because `pnpm --filter <pkg> dev` and each Dockerfile's runtime `CMD` both run with cwd set to that app's own directory.
- **`localhost` means something different depending on which process is asking.** From your host, `localhost:5432` reaches Postgres via the Docker port publish. From *inside* a container, `localhost` is that container's own loopback — it never reaches Postgres or Redis. `apps/api/.env` defaults to `localhost` (for running the API locally); `docker-compose.yml` overrides `POSTGRES_URL`/`REDIS_URL` to the `postgres`/`redis` service hostnames specifically for the containerized `api`/`worker` services.
- **Docker Compose's env-file parser is stricter than Node's `dotenv`.** Only `#` is a valid comment marker — `//` silently works in `dotenv` but hard-fails `docker compose up`.
- **`docker-compose.yml`'s per-service `env_file` must point at that app's real `.env`, not its `.env.example`.** The latter is a tracked template with placeholder values; pointing containers at it means real secrets (like `BETTER_AUTH_SECRET`) never actually reach them.
- **OAuth redirect URIs are registered externally.** The redirect URI is derived from `WEB_ORIGIN`, not configured via its own env var (see Configuration above) — but that derived URI still has to be registered by hand on the GitHub OAuth App / Google Cloud Console side whenever `WEB_ORIGIN` changes (e.g. moving from local dev to a real deployment).
- **Don't confuse this with the *GitHub App*'s own Setup/Webhook URLs** ([GitHub Integration](/architecture/github-integration/), repo integration — an entirely different registered application, see the `GITHUB_CLIENT_ID` row above). Those are unrelated to this login flow and are **not** proxied through `apps/web`: they're called directly by GitHub, server-to-server for the webhook and via a plain top-level redirect for setup, so there's no browser `fetch()` involved and no cross-site cookie problem to route around. They stay derived from `API_BASE_URL` (this API's own real address), same as always — only the OAuth *login* callback above moved to `WEB_ORIGIN`. See `apps/api/.env.example`'s "DERIVED CALLBACK / WEBHOOK URLS" section for both side by side.
- **Cross-site cookies between `apps/web` and `apps/api` don't reliably survive in production**, even with `SameSite=None; Secure` set correctly — verified live: the cookie is set correctly by `apps/api` and replaying it by hand against `/callback` works, but a real browser click still throws `state_mismatch`, and (separately) a real session cookie set at the end of a successful callback still doesn't survive a later `fetch("/token")` from `apps/web`. `apps/web/next.config.ts`'s rewrite sidesteps the whole problem by making every Better Auth cookie first-party to `apps/web`'s own domain instead. Full debugging trail: `.dev/errors-frontend-auth-integration.md` #10–#11.

## Related docs

- [System Design](/architecture/system-design/) — full data model and request flows
- [GitHub Integration](/architecture/github-integration/) — webhook ingestion, separate from user login
- [Getting Started](/orientation/getting-started/) — local setup including each app's `.env`

---

**Continue to [Chapter 6: Access & Inheritance](/architecture/access-and-inheritance/)** — now that someone's logged in, what they're actually allowed to see.
