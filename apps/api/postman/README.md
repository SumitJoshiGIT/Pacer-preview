# Postman collection

`aether-api.postman_collection.json` — generated from `apps/api/openapi.yaml` via
[`openapi-to-postmanv2`](https://github.com/postmanlabs/openapi-to-postman), plus one
hand-added folder (see below). Regenerate after changing `openapi.yaml`:

```bash
npx openapi-to-postmanv2 -s apps/api/openapi.yaml -o apps/api/postman/aether-api.postman_collection.json -p
```

Regenerating overwrites the file, including the hand-added **Auth (Better Auth)**
folder and the `baseUrl`/`bearerToken` variable defaults below — reapply those from
this file's git history, or from `.dev/` notes, before committing a regenerated copy.

## Import and use

1. Postman → Import → select `aether-api.postman_collection.json`.
2. Collection variables (Collection → Variables tab):
   - `baseUrl` — defaults to `http://localhost:4000/api/v1`. Point it at a deployed
     API instead by setting it to `https://<your-api>.onrender.com/api/v1`.
   - `bearerToken` — empty by default. Every business-route request (`orgs`,
     `projects`, `tasks`, ...) sends this as `Authorization: Bearer {{bearerToken}}`.
3. Run **Auth (Better Auth) → Sign in with email** (or **Sign up with email** first),
   then **Get JWT for current session** — copy its response `token` into the
   `bearerToken` variable. Every other folder is authenticated from there.

## Why there's a hand-added "Auth (Better Auth)" folder

Better Auth is mounted as raw Express middleware ahead of Nest's own router (see
`apps/api/src/main.ts`), so its routes (`/api/v1/auth/*`) were never part of the
Nest-controller-driven `openapi.yaml` this collection generates from — the converter
correctly produced zero requests for them. Without at least sign-in and the
session→JWT exchange, nobody importing this collection could ever obtain a token to
authenticate anything else here. Added by hand from
[`authentication.md`](../../docs/src/content/docs/architecture/authentication.md)'s
route reference table — not exhaustive (skips password reset, magic link, linked
accounts, session management), just enough to unblock testing everything else.

## Known gaps in the underlying `openapi.yaml`

Two folders are intentionally thin, matching real, current backend state (see
`.dev/errors-frontend-auth-integration.md` and this session's test-writing pass):

- **`payments`** — `PaymentService` is a stub; every method throws
  `NotImplementedException` today. The requests are here so the shape is ready once
  it's actually implemented.
- **`files`** — same stub situation in `FileService`.
