// Role is per-org membership (see OrgMember in ../../org/interfaces/org.interface),
// not a property of the user account itself — a user can hold different roles
// in different orgs. Kept here only as the shared type org membership uses.
export type UserRole = 'admin' | 'lead' | 'developer';

export interface User {
  id: string;
  name: string;
  email: string;
  // Short unique human-friendly id, auto-generated at signup (see
  // auth/better-auth.instance.ts's databaseHooks) — the one users search
  // each other by, distinct from the UUID `id` and from `email`.
  handle: string;
  createdAt?: string;
  updatedAt?: string;
}
