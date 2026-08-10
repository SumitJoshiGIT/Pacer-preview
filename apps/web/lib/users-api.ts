import { apiFetch, throwIfNotOk } from "./api-client";

export interface User {
  id: string;
  name: string;
  email: string;
  // Short unique human-friendly id — the one users search each other by,
  // distinct from id and email. Auto-generated at signup, editable here.
  handle: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface ListUsersParams {
  page?: number;
  limit?: number;
  // Matched ILIKE against name, email, and handle server-side.
  search?: string;
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  handle?: string;
}

export const userKeys = {
  list: (params?: ListUsersParams) => ["users", "list", params ?? {}] as const,
  me: ["users", "me"] as const,
};

function buildQuery(params: ListUsersParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function listUsers(params: ListUsersParams = {}): Promise<PaginatedResult<User>> {
  const res = await apiFetch(`/api/v1/users${buildQuery(params)}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: PaginatedResult<User> };
  return body.data;
}

export async function getMe(): Promise<User> {
  const res = await apiFetch("/api/v1/users/me");
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: User };
  return body.data;
}

// Separate from Better Auth's own authClient.updateUser() (which only
// covers name — see components/settings/profile-section.tsx): handle isn't
// registered as a client-settable field on the Better Auth side
// (additionalFields.handle has input: false there on purpose), so editing
// it goes through this business-API route instead.
export async function updateMe(input: UpdateUserInput): Promise<User> {
  const res = await apiFetch("/api/v1/users/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: User };
  return body.data;
}
