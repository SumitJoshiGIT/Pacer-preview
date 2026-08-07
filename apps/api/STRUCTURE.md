# API Structure

This document explains how `apps/api` is organized and the stack it's built on. The API is a [NestJS](https://nestjs.com/) application scaffolded to match the contract in [`openapi.yaml`](./openapi.yaml). Every controller/service pair here is **boilerplate only** — routes, DTOs, and typed method signatures are wired up, but the actual business logic and database access are intentionally left unimplemented (`throw new NotImplementedException()`).

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | [NestJS](https://nestjs.com/) 11 (`@nestjs/core`, `@nestjs/common`) | Modular, decorator-based Node.js framework |
| HTTP adapter | `@nestjs/platform-express` | Express under the hood; also provides `FileInterceptor` for multipart uploads |
| Language | TypeScript 5 | Strict-ish config via `tsconfig.json` / `tsconfig.build.json` |
| Runtime | Node.js | Entry point at `src/main.ts`, global prefix `api/v1` |
| Testing | Jest + `@nestjs/testing` | Unit specs (`*.spec.ts`) colocated with source; e2e specs in `test/` |
| Linting/formatting | ESLint (`typescript-eslint`) + Prettier | Config in `eslint.config.mjs` / `.prettierrc` |
| API contract | `openapi.yaml` | Source of truth for routes, request/response schemas |
| Reactive utils | RxJS | Used internally by Nest (interceptors, pipes) |

Not yet installed (left for whoever implements the business logic): a DB/ORM client (e.g. Prisma/TypeORM), `class-validator`/`class-transformer` for DTO validation, `@nestjs/passport` + `passport-jwt`/`passport-google-oauth20`/`passport-github2` for real auth, and a Razorpay SDK.

## Folder-by-folder

### `src/main.ts`
Application bootstrap. Creates the Nest app, sets the global route prefix (`api/v1`, matching `openapi.yaml`'s `servers` entry), and starts the HTTP listener.

### `src/app.module.ts`
Root module. Imports every feature module below and mounts the top-level `AppController`.

### `src/app.controller.ts` / `src/app.service.ts`
Default Nest-generated root route (`GET /`). Not part of the OpenAPI contract; kept as scaffold sanity-check.

### `src/common/`
Shared, cross-module building blocks so individual features don't redefine the same shapes:
- `dto/pagination-query.dto.ts` — `page`/`limit` query params used by list endpoints.
- `interfaces/paginated-result.interface.ts` — generic `{ items, page, limit, total }` wrapper used as a return type for paginated service methods.

### `src/health/`
`GET /health`. `HealthController` → `HealthService`. The only module with a real (trivial) implementation, since a health check doesn't depend on business logic or a database.

### `src/auth/`
Authentication surface: register, login, refresh, logout, and Google/GitHub OAuth start + callback routes.
- `auth.controller.ts` / `auth.service.ts` — one method per `openapi.yaml` `/auth/*` path.
- `dto/` — `RegisterDto`, `LoginDto`, `RefreshTokenDto`.
- `interfaces/auth-response.interface.ts` — shape returned by successful auth flows (`accessToken`, `refreshToken`, `user`).
- `guards/jwt-auth.guard.ts` — placeholder `JwtAuthGuard` (`CanActivate`) applied to every route that requires `bearerAuth` per the spec. Currently throws `NotImplementedException` — replace with real JWT verification.

### `src/user/`
`GET/PATCH /users/me`, `GET /users`, `GET/PATCH/DELETE /users/:userId`.
- `user.controller.ts` / `user.service.ts`
- `dto/update-user.dto.ts`
- `interfaces/user.interface.ts` — also the canonical `User` shape reused by `auth` and `org`.

### `src/project/`
`GET/POST /projects`, `GET/PATCH/DELETE /projects/:projectId`.
- `project.controller.ts` / `project.service.ts`
- `dto/create-project.dto.ts`, `dto/update-project.dto.ts`
- `interfaces/project.interface.ts`

### `src/task/`
Tasks are nested under projects for listing/creation, but flat for individual access — so this module has **two** controllers sharing one service:
- `project-tasks.controller.ts` — `GET/POST /projects/:projectId/tasks`.
- `task.controller.ts` — `GET/PATCH/DELETE /tasks/:taskId`.
- `task.service.ts`, `dto/create-task.dto.ts`, `dto/update-task.dto.ts`, `interfaces/task.interface.ts`.

### `src/file/`
`GET /files`, `POST /files` (multipart upload), `GET/DELETE /files/:fileId`.
- `file.controller.ts` uses `@nestjs/platform-express`'s `FileInterceptor`/`@UploadedFile()` to accept the binary upload described in the spec's `FileUploadRequest`.
- `file.service.ts`, `dto/upload-file.dto.ts` (the non-file fields, e.g. `projectId`), `interfaces/file.interface.ts`.

### `src/report/`
`GET /reports`, `POST /reports` (generate a report).
- `report.controller.ts` / `report.service.ts`, `dto/create-report.dto.ts`, `interfaces/report.interface.ts`.

### `src/notification/`
`GET /notifications` — read-only, no create/update/delete in the spec.
- `notification.controller.ts` / `notification.service.ts`, `interfaces/notification.interface.ts`.

### `src/payment/`
Razorpay integration: `POST /payments/razorpay/orders`, `POST /payments/razorpay/verify` (both bearer-protected), and `POST /payments/razorpay/callback` (public webhook, no guard, matching the spec's `security: []`).
- `payment.controller.ts` / `payment.service.ts`
- `dto/create-razorpay-order.dto.ts`, `dto/verify-razorpay-payment.dto.ts`, `dto/razorpay-webhook-event.dto.ts`
- `interfaces/razorpay.interface.ts` — `RazorpayOrder`, `RazorpayVerifyResult`.

### `src/org/`
Organization / multi-tenant CRUD plus membership management (`GET/POST /orgs`, `GET/PATCH/DELETE /orgs/:orgId`, `GET/POST /orgs/:orgId/members`, `DELETE /orgs/:orgId/members/:userId`). This isn't part of `openapi.yaml` — it scaffolds the multi-tenancy and RBAC requirements described in the architecture docs (`docs/architecture/requirements.md`: strict tenant isolation, Admin/Lead/Developer-style roles), reusing the `User` role enum for member roles.
- `org.controller.ts` / `org.service.ts`
- `dto/create-org.dto.ts`, `dto/update-org.dto.ts`, `dto/add-org-member.dto.ts`
- `interfaces/org.interface.ts` — `Org`, `OrgMember`.

## Conventions used throughout

- **Guards**: every controller whose routes require `bearerAuth` in `openapi.yaml` is decorated with `@UseGuards(JwtAuthGuard)` (class-level, or method-level where a controller mixes public and protected routes, e.g. `AuthController`, `PaymentController`).
- **Service stubs**: every unimplemented method throws `NotImplementedException` rather than returning fake data, so hitting an endpoint before it's implemented fails loudly (HTTP 501) instead of silently.
- **DTOs**: plain TypeScript classes with typed fields matching the OpenAPI schemas. No `class-validator` decorators yet — add them (and the `ValidationPipe`) when request validation is implemented.
- **Interfaces**: one `interfaces/*.interface.ts` per resource, mirroring the OpenAPI component schemas, used as service return types.
