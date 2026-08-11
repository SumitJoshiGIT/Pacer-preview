---
title: 'Chapter 7: Roles & Permissions'
description: The custom role catalog, permission model, and PermissionsGuard that replaced the old fixed-role OrgRolesGuard.
slug: architecture/roles-and-permissions
---

:::note[Chapter 7 · Part II — Architecture]
**What you'll learn:** the custom role catalog and `PermissionsGuard` — what turns "has access" (Chapter 6) into "is allowed to do this specific thing." **Builds on:** [Chapter 6](/architecture/access-and-inheritance/) directly; this is its natural second half.
:::

Until this system existed, authorization was a single flat check: `org_members.role` (one of `admin`/`lead`/`developer`) against a hardcoded allow-list on each route (`OrgRolesGuard`). `project_members.role` and `project_teams.role` were free text with zero enforcement weight. This document covers what replaced it — a proper role/permission catalog, still built alongside the old data rather than requiring a breaking migration of it. See [Access & Inheritance](/architecture/access-and-inheritance/) for how project access itself (direct membership, invitations, team grants) is composed; this document is about what a person is *allowed to do* once they have access, not how they got it.

## The model

Three new tables, additive to the existing schema:

```mermaid
erDiagram
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : "granted by"
  org_members }o--o| roles : "role_id (optional)"
  project_members }o--o| roles : "role_id (optional)"
  project_teams }o--o| roles : "role_id (optional)"
```

- **`roles`** — org-owned. Every org gets 3 protected (`is_system = true`) rows — Admin, Lead, Developer — bridged to the legacy `org_role` enum via `system_key`. Orgs can also define custom roles at `org` / `project` / `team` scope.
- **`permissions`** — a single, fixed, global catalog (not org-configurable). Resource+action pairs like `project:members:manage`, scope-tagged to match `roles.scope`.
- **`role_permissions`** — which permissions a role grants.
- `org_members.role_id`, `project_members.role_id`, `project_teams.role_id` — nullable. `NULL` means "resolve via the legacy column instead" (the enum for org, nothing for project/team — those never had permission meaning). Non-`NULL` means an admin explicitly assigned a role from the catalog.

Nothing here is migration-driven — this codebase has no migration framework (see the note in `infra/postgres/init.sql`'s RBAC comment block). Both the permission catalog and each org's 3 system roles come into existence lazily, the first time anything asks for them (`RoleService.ensurePermissionCatalogSeeded` / `ensureSystemRolesSeeded`), the same pattern `InvitationService.expireStalePending` already used elsewhere in this codebase.

## The permission catalog

Defined in code (`apps/api/src/role/permission-catalog.ts`), not the database — only *which roles hold which permissions* is org-configurable, not the catalog itself. Scoped to exactly the resources that already had `OrgRolesGuard` checks before this system existed (orgs, projects, teams, invitations); tasks/files/reports/github/retrieval never had a role concept and giving them one is a separate, larger scope than this pass covered.

Built-in role matrix (`SYSTEM_ROLE_PERMISSIONS` in the same file): **Admin** gets every permission. **Lead** gets everything except the three org-governance permissions (`org:manage`, `org:billing:manage`, `org:roles:manage`) — day-to-day people/project/team management, not account-level control. **Developer** gets read-only access across every scope, excluding billing entirely.

## How a check resolves — `RoleService.getEffectivePermissions`

A person's effective permission set for a given scope is the **union**, never an override, of every applicable role they simultaneously hold:

1. Their org role — always the legacy enum role's permissions (resolved through `system_key`), **plus** `role_id`'s permissions on top if a custom role was also assigned. This is the floor for every check, org-scope and project-scope alike, and it matches `OrgRolesGuard`'s old behavior exactly (org role alone gated project-scoped mutating routes), so migrating a route to the new system never makes it *more* restrictive than it already was. Critically, assigning a custom `role_id` can only ever *add* permissions on top of the enum role, never take any away — an admin who gets assigned an empty-permission custom role keeps every admin permission. (An earlier version of this resolver treated `role_id` as replacing the enum role instead of adding to it, which let exactly that scenario lock an admin out of their own org.)
2. For project-scope checks: their direct `project_members.role_id`, if an admin assigned one.
3. For project-scope checks: any `project_teams.role_id` reachable through `project_teams` × `team_members` — the same join `ProjectService.listTeamGrantedMembers` uses for display (see Access & Inheritance).

`PermissionsGuard` (`apps/api/src/common/authorization/permissions.guard.ts`) calls this and checks the route's required key is in the result. `@RequirePermission(key, source)` (`permissions.decorator.ts`) is the direct successor to `@RequireOrgRole` — same opt-in-per-route shape, same `source` resolution (`org` / `project` / `team` / `body`), just checking a specific capability instead of a role-name allow-list. Every controller that used `OrgRolesGuard` (`org`, `project`, `team` + `org-teams`, both invitation controllers) has been migrated; the old guard and decorator are deleted.

## What's newly gated that wasn't before

Every previously-open `GET` on these controllers (`GET /orgs/:orgId`, `GET /orgs/:orgId/members`, `GET /projects/:projectId`, `GET /projects/:projectId/members`, `GET /projects/:projectId/teams`, `GET /projects/:projectId/team-members`, `GET /teams/:teamId`, `GET /teams/:teamId/members`, and the two invitation list endpoints) now requires the matching `*:read` permission. Before this pass, any authenticated user — member or not — could read any org's/project's/team's roster. Every built-in role gets read access to its own scope by default, so in practice this only removes access from people who weren't members to begin with.

## Managing roles

Org-scope custom roles are managed from each org's **Roles** tab (`apps/web/components/organizations/roles-tab.tsx`) — create a role (org/project/team scope + name), rename it or edit its description inline, pick which permissions it grants (a full-replace save, not incremental), delete it. Built-in roles are shown read-only with a "Protected" badge; the API rejects renaming, deleting, or changing their permissions (`RoleService.update`/`remove`/`setRolePermissions` all check `is_system` first).

**Assigning** a custom role to a specific person is wired into the existing member-management UI, not a separate screen:

- **Org members** — `OrgDetailSection`'s Members tab role `<Select>` (`apps/web/components/organizations/org-detail-section.tsx`) lists the 3 built-in roles plus any org-scope custom roles; picking one sends `roleId` alongside the legacy `role` field.
- **Project members / team grants** — `ProjectTeamDialog`'s Members and Teams panels (`apps/web/components/projects/project-team-dialog.tsx`) each have a second "permission role" `<Select>` next to the existing free-text role `<Input>` — the free-text label stays independent (still shown, still editable), the picker is what actually sets `roleId`.

All three call sites use the same three-state contract on the underlying `PATCH .../members/:userId` / `PATCH .../teams/:teamId` endpoints: **omit** `roleId` to leave any existing assignment untouched, send a **role id** to assign/replace one, or send explicit **`null`** to clear it. The `null` case matters more than it looks — switching a member's dropdown back to a built-in role has to actively clear a previously-assigned custom `role_id`, or they'd silently keep that role's permissions even though the UI no longer shows it. `OrgService.updateMember` / `ProjectService.updateMember` / `ProjectService.updateTeamGrant` all rely on `buildSetClause` distinguishing `undefined` (skip) from `null` (set to `NULL`) to make this work.

Team-scope custom roles are creatable via the API for completeness of the catalog, but **not yet assignable** — `team_members` has no per-row role column to attach one to (a team's project-facing role has always come from `project_teams`, uniform across every member). Extending that is a known follow-up, not a silent gap.

---

**Continue to [Chapter 8: GitHub Integration](/architecture/github-integration/)** — access and permissions covered, now the feature they're actually gating: pulling a repo's data in.
