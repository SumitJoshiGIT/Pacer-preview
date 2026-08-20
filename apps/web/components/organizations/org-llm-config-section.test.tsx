import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { LlmConfigResponse } from "@/lib/llm-config-api";

const { getLlmConfig, updateLlmConfig, deleteLlmConfig } = vi.hoisted(() => ({
  getLlmConfig: vi.fn(),
  updateLlmConfig: vi.fn(),
  deleteLlmConfig: vi.fn(),
}));
vi.mock("@/lib/llm-config-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/llm-config-api")>("@/lib/llm-config-api");
  return { ...actual, getLlmConfig, updateLlmConfig, deleteLlmConfig };
});

const { getMyOrgPermissions } = vi.hoisted(() => ({ getMyOrgPermissions: vi.fn() }));
vi.mock("@/lib/orgs-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/orgs-api")>("@/lib/orgs-api");
  return { ...actual, getMyOrgPermissions };
});

import { OrgLlmConfigSection } from "./org-llm-config-section";

const SUPPORTED_PROVIDERS = [
  { id: "claude" as const, label: "Claude (Anthropic)", requiresApiKey: true, requiresBaseUrl: false },
  { id: "ollama" as const, label: "Ollama (self-hosted)", requiresApiKey: false, requiresBaseUrl: true },
];

const unconfigured: LlmConfigResponse = { config: null, supportedProviders: SUPPORTED_PROVIDERS };
const configured: LlmConfigResponse = {
  config: { provider: "claude", model: "claude-opus-5", baseUrl: null, hasApiKey: true },
  supportedProviders: SUPPORTED_PROVIDERS,
};

function renderSection() {
  return render(<OrgLlmConfigSection orgId="org-1" />, { wrapper: createQueryWrapper() });
}

describe("OrgLlmConfigSection", () => {
  beforeEach(() => {
    getLlmConfig.mockReset();
    updateLlmConfig.mockReset();
    deleteLlmConfig.mockReset();
    getMyOrgPermissions.mockReset();
  });

  it("shows the platform-default note and no form when the caller lacks org:ai:manage", async () => {
    getMyOrgPermissions.mockResolvedValue([]);
    getLlmConfig.mockResolvedValue(unconfigured);
    renderSection();

    expect(await screen.findByText(/no provider configured/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/provider/i)).not.toBeInTheDocument();
  });

  it("renders the provider form when the caller has org:ai:manage", async () => {
    getMyOrgPermissions.mockResolvedValue(["org:ai:manage"]);
    getLlmConfig.mockResolvedValue(unconfigured);
    renderSection();

    expect(await screen.findByLabelText(/provider/i)).toBeInTheDocument();
  });

  it("shows the currently-configured provider and model", async () => {
    getMyOrgPermissions.mockResolvedValue(["org:ai:manage"]);
    getLlmConfig.mockResolvedValue(configured);
    renderSection();

    const banner = await screen.findByText(/currently using/i);
    expect(banner.textContent).toContain("Claude (Anthropic)");
    expect(banner.textContent).toContain("claude-opus-5");
  });

  it("swaps to a base URL field instead of an API key field for ollama", async () => {
    getMyOrgPermissions.mockResolvedValue(["org:ai:manage"]);
    getLlmConfig.mockResolvedValue(unconfigured);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByLabelText(/provider/i));
    await user.click(await screen.findByText("Ollama (self-hosted)"));

    expect(await screen.findByLabelText(/base url/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
  });

  it("saves the selected provider and API key", async () => {
    getMyOrgPermissions.mockResolvedValue(["org:ai:manage"]);
    getLlmConfig.mockResolvedValue(unconfigured);
    updateLlmConfig.mockResolvedValue({ provider: "claude", model: null, baseUrl: null, hasApiKey: true });
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByLabelText(/provider/i));
    await user.click(await screen.findByText("Claude (Anthropic)"));
    await user.type(await screen.findByLabelText(/api key/i), "sk-real");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(updateLlmConfig).toHaveBeenCalledWith("org-1", {
        provider: "claude",
        apiKey: "sk-real",
        baseUrl: undefined,
        model: undefined,
      }),
    );
  });

  it("reverts to the platform default", async () => {
    getMyOrgPermissions.mockResolvedValue(["org:ai:manage"]);
    getLlmConfig.mockResolvedValue(configured);
    deleteLlmConfig.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole("button", { name: /revert to platform default/i }));

    await waitFor(() => expect(deleteLlmConfig).toHaveBeenCalledWith("org-1"));
  });
});
