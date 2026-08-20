// jwt-auth.guard.ts (imported for JwtAuthGuard) pulls in better-auth.instance.ts,
// which imports the `better-auth` package — ESM-only, unparseable by Jest's
// default CJS transform. Same fix as retrieval.controller.spec.ts.
jest.mock('../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks'
}));

import { LlmConfigController } from './llm-config.controller';
import { LlmConfigService } from './llm-config.service';

describe('LlmConfigController', () => {
  const getForOrg = jest.fn();
  const listSupportedProviders = jest.fn();
  const upsert = jest.fn();
  const remove = jest.fn();
  let controller: LlmConfigController;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new LlmConfigController({
      getForOrg,
      listSupportedProviders,
      upsert,
      remove
    } as unknown as LlmConfigService);
  });

  it('getConfig returns the org config alongside the supported-provider catalog', async () => {
    getForOrg.mockResolvedValue({ provider: 'claude', model: null, baseUrl: null, hasApiKey: true });
    listSupportedProviders.mockReturnValue([{ id: 'claude', label: 'Claude (Anthropic)', requiresApiKey: true, requiresBaseUrl: false }]);

    const result = await controller.getConfig('org-1');

    expect(getForOrg).toHaveBeenCalledWith('org-1');
    expect(result).toEqual({
      config: { provider: 'claude', model: null, baseUrl: null, hasApiKey: true },
      supportedProviders: [{ id: 'claude', label: 'Claude (Anthropic)', requiresApiKey: true, requiresBaseUrl: false }]
    });
  });

  it('update delegates to the service upsert', async () => {
    upsert.mockResolvedValue({ provider: 'ollama', model: null, baseUrl: 'http://localhost:11434', hasApiKey: false });

    const result = await controller.update('org-1', { provider: 'ollama', baseUrl: 'http://localhost:11434' } as never);

    expect(upsert).toHaveBeenCalledWith('org-1', { provider: 'ollama', baseUrl: 'http://localhost:11434' });
    expect(result).toEqual({ provider: 'ollama', model: null, baseUrl: 'http://localhost:11434', hasApiKey: false });
  });

  it('remove deletes the org config and reports success', async () => {
    remove.mockResolvedValue(undefined);

    await expect(controller.remove('org-1')).resolves.toEqual({ removed: true });
    expect(remove).toHaveBeenCalledWith('org-1');
  });
});
