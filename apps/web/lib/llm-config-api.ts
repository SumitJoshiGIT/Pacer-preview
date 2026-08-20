import { apiFetch, throwIfNotOk } from "./api-client";

export type LlmProviderId = "claude" | "gemini" | "openai" | "deepseek" | "ollama";

export interface SupportedProvider {
  id: LlmProviderId;
  label: string;
  requiresApiKey: boolean;
  requiresBaseUrl: boolean;
}

export interface LlmConfigSummary {
  provider: LlmProviderId;
  model: string | null;
  baseUrl: string | null;
  hasApiKey: boolean;
}

export interface LlmConfigResponse {
  config: LlmConfigSummary | null;
  supportedProviders: SupportedProvider[];
}

export interface UpdateLlmConfigInput {
  provider: LlmProviderId;
  // Omit to keep the currently-stored key — only valid when provider is
  // unchanged from the existing config. See LlmConfigService.upsert.
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export const llmConfigKeys = {
  detail: (orgId: string) => ["orgs", orgId, "llm-config"] as const,
};

export async function getLlmConfig(orgId: string): Promise<LlmConfigResponse> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/llm-config`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: LlmConfigResponse };
  return body.data;
}

export async function updateLlmConfig(orgId: string, input: UpdateLlmConfigInput): Promise<LlmConfigSummary> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/llm-config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: LlmConfigSummary };
  return body.data;
}

export async function deleteLlmConfig(orgId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/orgs/${orgId}/llm-config`, { method: "DELETE" });
  await throwIfNotOk(res);
}
