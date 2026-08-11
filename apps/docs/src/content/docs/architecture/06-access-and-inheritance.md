---
title: 'Chapter 6: Access & Inheritance'
description: How project access is composed from direct membership, invitations, and team grants — and the precedence rules the Members panels render against.
slug: architecture/access-and-inheritance
---

:::note[Chapter 6 · Part II — Architecture]
**What you'll learn:** how a person ends up with access to a project — direct membership, invitations, and team grants — and why the Members panels show all three at once instead of picking one. **Builds on:** [Chapter 5](/architecture/authentication/)'s login flow. Read this before Chapter 7 — permissions are checked *on top of* the access this chapter describes.
:::

A person's access to a project comes from up to three independent sources, and — this is the rule this document exists to state precisely — **they are never collapsed into one status.** A person can hold several of them at once; the Members panel (`apps/web/components/projects/project-team-dialog.tsx`'s `MembersPanel`, and its org-scoped counterpart `apps/web/components/organizations/org-detail-section.tsx`'s `MembersTab`) renders every applicable source for a person, not "whichever looks most important."

This matters in practice: a person invited directly to a project can *separately* end up with real access through their team being granted access later. Before this was fixed, the Members panel only knew about the direct invitation and showed that person as merely "Invited" — misleading, since they already had effective access. See the fix in `ProjectService.listTeamGrantedMembers` and `MembersPanel`'s `MemberRow` shape below.

## The three sources

| Source | Table(s) | Granted by | Notes |
| --- | --- | --- | --- |
| Direct membership | `project_members` | Accepting an invitation | The only way a `project_members` row is ever created — see `InvitationService.accept`. |
| Invitation | `invitations` (`scope='project'`) | `POST /projects/:projectId/invitations` | `pending` = not yet access; `expired`/`declined`/`revoked` = no longer relevant, display-only history. |
| Team grant | `project_teams` × `team_members` | `POST /projects/:projectId/teams` (grants a team, not a person) | Live, not a snapshot — every current *and future* member of the granted team inherits the role, computed at read time. |

`project_members`/`invitations` are about *one person*. `project_teams` is about *one team* — it has no invitation step of its own (the org already controls the team being granted access) and grants nothing to any individual directly. Resolving a team grant down to the people who inherit it means joining `project_teams` to `team_members`:

```sql
SELECT tm.user_id, pt.team_id, t.name AS team_name, pt.role
FROM project_teams pt
JOIN team_members tm ON tm.team_id = pt.team_id
JOIN teams t ON t.id = pt.team_id
WHERE pt.project_id = $1
```

This is `ProjectService.listTeamGrantedMembers`, exposed as `GET /projects/:projectId/team-members`. Nothing else in the codebase performs this join — `ProjectService.listTeams` returns the raw grants (team + role), not people, on purpose (see `apps/web/lib/project-teams-api.ts`'s own comment: listed separately, never flattened together, so it's always clear whether access came from a team grant or a direct invite).

```mermaid
flowchart LR
  PM[(project_members\ndirect, accepted)]
  INV[(invitations\nscope=project)]
  PT[(project_teams\ngrant: team_id + role)]
  TM[(team_members\nteam roster)]

  PT -->|JOIN| TM -->|listTeamGrantedMembers| ROWS
  PM --> ROWS
  INV --> ROWS
  ROWS["MembersPanel row per person\n(direct status + team badges, independently)"]
```

## Display precedence

For a single person, the panel renders:

- **At most one direct status** — `accepted` / `invited` / `expired`, from `project_members` (if accepted) or their most recent `invitations` row otherwise. A person is never both an accepted direct member and pending on their own invitation at once: `InvitationService.accept` is the only path that creates a `project_members` row, and it does so *from* an invitation, converting it to `status='accepted'` in the same transaction.
- **Zero or more team-grant badges** — one per granted team the person belongs to, shown alongside (never instead of) their direct status. Someone on two granted teams gets two badges, each with that team's own role; these are not merged into one label.

A **stale/expired individual invitation is display-only history and grants nothing on its own.** If a team grant also applies to that person, their actual access comes entirely from the team grant — the UI must not be read as "Invited"/"Expired" meaning "this person currently has no access." That misreading is exactly the bug this document's precedence rule fixes.

## Revoke semantics

Revoking one source never touches another:

- Revoking a person's pending individual invitation (`InvitationService.revoke`, inviter-side, admin/lead-gated — distinct from `accept`/`decline`, which are the invitee's own actions) removes only that invitation. If the person also has team-derived access, it's untouched — the Members panel keeps showing their team badge after the invite row disappears.
- Revoking a team's project grant (`ProjectService.revokeTeam`) removes access for every member of that team, *unless* a given member separately holds a direct `project_members` row — that row is untouched by revoking the team grant.

Only `pending` invitations can be revoked (`status='pending'`) — an already-`expired` one is rejected with a "This invitation has already expired" error, same as trying to accept or decline one past its `expires_at`. See `InvitationService.expireStalePending`, which lazily flips stale `pending` rows to `expired` at the top of every invitation read/write, so status is always current before `revoke` (or anything else) inspects it.

## From display to authorization

This document describes *access* — the sources above are what the Members panel renders. What a person holding that access is actually *allowed to do* is a separate question, covered next in [Chapter 7](/architecture/roles-and-permissions/): `PermissionsGuard` resolves effective permissions from the same `project_teams` × `team_members` join `listTeamGrantedMembers` uses here, plus each person's org role and any custom role assigned to their direct membership or team grant — so the access this chapter describes and the permissions the next one checks are built on the same underlying joins, not two disconnected systems. (`OrgRolesGuard`, the single flat org-role check this system replaced, no longer exists.)

---

**Continue to [Chapter 7: Roles & Permissions](/architecture/roles-and-permissions/)** — what a person with the access described above is actually allowed to do with it.
