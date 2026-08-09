import { apiFetch, throwIfNotOk } from "./api-client";

export interface User {
  id: string;
  name: string;
  email: string;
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
}

export const userKeys = {
  list: (params?: ListUsersParams) => ["users", "list", params ?? {}] as const,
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
