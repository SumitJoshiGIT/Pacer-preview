import { apiFetch, throwIfNotOk } from "./api-client";

export interface Org {
  id: string;
  name: string;
  slug: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface ListOrgsParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface CreateOrgInput {
  name: string;
  slug?: string;
}

export interface UpdateOrgInput {
  name?: string;
  slug?: string;
}

export const orgKeys = {
  all: ["orgs"] as const,
  list: (params?: ListOrgsParams) => ["orgs", "list", params ?? {}] as const,
  detail: (orgId: string) => ["orgs", "detail", orgId] as const,
};

function buildQuery(params: ListOrgsParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function listOrgs(params: ListOrgsParams = {}): Promise<PaginatedResult<Org>> {
  const res = await apiFetch(`/api/v1/orgs${buildQuery(params)}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: PaginatedResult<Org> };
  return body.data;
}

export async function getOrg(orgId: string): Promise<Org> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Org };
  return body.data;
}

export async function createOrg(input: CreateOrgInput): Promise<Org> {
  const res = await apiFetch("/api/v1/orgs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Org };
  return body.data;
}

export async function updateOrg(orgId: string, input: UpdateOrgInput): Promise<Org> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Org };
  return body.data;
}

export async function deleteOrg(orgId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}`, { method: "DELETE" });
  await throwIfNotOk(res);
}
