"use client";

import { useEffect, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { useOrgPermissions } from "@/lib/use-org-permissions";
import {
  deleteLlmConfig,
  getLlmConfig,
  llmConfigKeys,
  updateLlmConfig,
  type LlmProviderId,
  type SupportedProvider,
} from "@/lib/llm-config-api";

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

/**
 * Bring-your-own-model: which LLM synthesizes this org's retrieval/chat
 * answers, and whose credentials pay for it. No config saved means every
 * project in the org falls back to the platform's own default provider —
 * this section is purely additive, never required.
 */
export function OrgLlmConfigSection({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const permissions = useOrgPermissions(orgId);
  const canManage = permissions.has("org:ai:manage");

  const configQuery = useQuery({ queryKey: llmConfigKeys.detail(orgId), queryFn: () => getLlmConfig(orgId) });

  const [provider, setProvider] = useState<LlmProviderId | "">("");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!configQuery.data) return;
    const { config } = configQuery.data;
    setProvider(config?.provider ?? "");
    setBaseUrl(config?.baseUrl ?? "");
    setModel(config?.model ?? "");
    setApiKey(""); // never pre-filled — the API never returns the decrypted key
  }, [configQuery.data]);

  function invalidate() {
    return queryClient.invalidateQueries({ queryKey: llmConfigKeys.detail(orgId) });
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      updateLlmConfig(orgId, {
        provider: provider as LlmProviderId,
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
        baseUrl: baseUrl.trim() ? baseUrl.trim() : undefined,
        model: model.trim() ? model.trim() : undefined,
      }),
    onSuccess: async () => {
      await invalidate();
      setApiKey("");
      setError(null);
      toast.success("AI model configuration saved");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const revertMutation = useMutation({
    mutationFn: () => deleteLlmConfig(orgId),
    onSuccess: async () => {
      await invalidate();
      setError(null);
      toast.success("Reverted to the platform default");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const supportedProviders = configQuery.data?.supportedProviders ?? [];
  const selectedMeta: SupportedProvider | undefined = supportedProviders.find((p) => p.id === provider);
  const hasConfig = Boolean(configQuery.data?.config);
  const dirty =
    provider !== (configQuery.data?.config?.provider ?? "") ||
    apiKey.trim() !== "" ||
    baseUrl.trim() !== (configQuery.data?.config?.baseUrl ?? "") ||
    model.trim() !== (configQuery.data?.config?.model ?? "");

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI model</CardTitle>
        <CardDescription>
          Bring your own model: choose which LLM answers questions across this organization's projects, using your own
          API key. Leave unconfigured to use the platform default.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {configQuery.isLoading || permissions.isLoading ? (
          <div className="h-32 w-full animate-pulse rounded bg-muted" />
        ) : (
          <>
            {hasConfig && configQuery.data?.config && (
              <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2.5 text-sm">
                <Sparkles className="size-4 text-muted-foreground" />
                <span>
                  Currently using{" "}
                  <span className="font-medium">
                    {supportedProviders.find((p) => p.id === configQuery.data?.config?.provider)?.label ??
                      configQuery.data.config.provider}
                  </span>
                  {configQuery.data.config.model ? ` (${configQuery.data.config.model})` : ""}
                </span>
              </div>
            )}

            {!hasConfig && (
              <p className="text-sm text-muted-foreground">
                No provider configured — projects in this organization use the platform default.
              </p>
            )}

            {canManage && (
              <div className="max-w-md space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="llm-provider">Provider</Label>
                  <Select value={provider} onValueChange={(v) => setProvider(v as LlmProviderId)}>
                    <SelectTrigger id="llm-provider" className="w-full">
                      <SelectValue placeholder="Select a provider" />
                    </SelectTrigger>
                    <SelectContent>
                      {supportedProviders.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selectedMeta?.requiresApiKey && (
                  <div className="space-y-1.5">
                    <Label htmlFor="llm-api-key">API key</Label>
                    <Input
                      id="llm-api-key"
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={hasConfig ? "Leave blank to keep the current key" : "sk-..."}
                    />
                  </div>
                )}

                {selectedMeta?.requiresBaseUrl && (
                  <div className="space-y-1.5">
                    <Label htmlFor="llm-base-url">Base URL</Label>
                    <Input
                      id="llm-base-url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="http://localhost:11434"
                    />
                  </div>
                )}

                {selectedMeta && (
                  <div className="space-y-1.5">
                    <Label htmlFor="llm-model">Model (optional)</Label>
                    <Input
                      id="llm-model"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="Uses the provider's default when left blank"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    disabled={!provider || !dirty || saveMutation.isPending}
                    onClick={() => saveMutation.mutate()}
                  >
                    {saveMutation.isPending ? "Saving..." : "Save"}
                  </Button>
                  {hasConfig && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revertMutation.isPending}
                      onClick={() => revertMutation.mutate()}
                    >
                      <RotateCcw className="size-4" />
                      Revert to platform default
                    </Button>
                  )}
                </div>
              </div>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
