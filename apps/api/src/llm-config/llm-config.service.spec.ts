import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { LlmConfigService } from './llm-config.service';
import { PG_POOL } from '../database/database.module';
import { SHARED_CRYPTO } from '../common/shared-crypto.provider';
import { SHARED_LLM_CATALOG } from './shared-llm-catalog.provider';

const SUPPORTED_PROVIDERS = [
  { id: 'claude', label: 'Claude (Anthropic)', requiresApiKey: true, requiresBaseUrl: false },
  { id: 'gemini', label: 'Gemini (Google)', requiresApiKey: true, requiresBaseUrl: false },
  { id: 'openai', label: 'OpenAI', requiresApiKey: true, requiresBaseUrl: false },
  { id: 'deepseek', label: 'DeepSeek', requiresApiKey: true, requiresBaseUrl: false },
  { id: 'ollama', label: 'Ollama (self-hosted)', requiresApiKey: false, requiresBaseUrl: true }
];

describe('LlmConfigService', () => {
  let service: LlmConfigService;
  const query = jest.fn();
  const encrypt = jest.fn((v: string) => `encrypted(${v})`);
  const decrypt = jest.fn((v: string) => v.replace(/^encrypted\(|\)$/g, ''));

  beforeEach(async () => {
    jest.resetAllMocks();
    encrypt.mockImplementation((v: string) => `encrypted(${v})`);
    decrypt.mockImplementation((v: string) => v.replace(/^encrypted\(|\)$/g, ''));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LlmConfigService,
        { provide: PG_POOL, useValue: { query } },
        { provide: SHARED_CRYPTO, useValue: { encrypt, decrypt } },
        { provide: SHARED_LLM_CATALOG, useValue: { supportedProviders: SUPPORTED_PROVIDERS } }
      ]
    }).compile();

    service = module.get<LlmConfigService>(LlmConfigService);
  });

  describe('getForOrg', () => {
    it('returns null when the org has never configured BYOM', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.getForOrg('org-1')).resolves.toBeNull();
    });

    it('never surfaces the decrypted key, only hasApiKey', async () => {
      query.mockResolvedValueOnce({
        rows: [{ provider: 'claude', model: 'claude-haiku-4-5', api_key_encrypted: 'encrypted(secret)', base_url: null }]
      });

      await expect(service.getForOrg('org-1')).resolves.toEqual({
        provider: 'claude',
        model: 'claude-haiku-4-5',
        baseUrl: null,
        hasApiKey: true
      });
      expect(decrypt).not.toHaveBeenCalled();
    });
  });

  describe('upsert', () => {
    it('rejects an unsupported provider', async () => {
      await expect(service.upsert('org-1', { provider: 'unknown' as never })).rejects.toThrow(BadRequestException);
    });

    it('requires an API key for a provider that needs one, on first save', async () => {
      query.mockResolvedValueOnce({ rows: [] }); // getRow — no existing config
      await expect(service.upsert('org-1', { provider: 'claude' })).rejects.toThrow(BadRequestException);
    });

    it('requires a base URL for ollama', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.upsert('org-1', { provider: 'ollama' })).rejects.toThrow(BadRequestException);
    });

    it('encrypts and stores a fresh API key', async () => {
      query.mockResolvedValueOnce({ rows: [] }); // getRow
      query.mockResolvedValueOnce({ rows: [] }); // upsert

      const result = await service.upsert('org-1', { provider: 'claude', apiKey: 'sk-real' });

      expect(encrypt).toHaveBeenCalledWith('sk-real');
      expect(query.mock.calls[1][0]).toContain('INSERT INTO llm_provider_configs');
      expect(query.mock.calls[1][1]).toEqual(['org-1', 'claude', null, 'encrypted(sk-real)', null]);
      expect(result).toEqual({ provider: 'claude', model: null, baseUrl: null, hasApiKey: true });
    });

    it('keeps the existing encrypted key when apiKey is omitted and the provider is unchanged', async () => {
      query.mockResolvedValueOnce({
        rows: [{ provider: 'claude', model: null, api_key_encrypted: 'encrypted(old-key)', base_url: null }]
      });
      query.mockResolvedValueOnce({ rows: [] });

      const result = await service.upsert('org-1', { provider: 'claude', model: 'claude-opus-5' });

      expect(encrypt).not.toHaveBeenCalled();
      expect(query.mock.calls[1][1]).toEqual(['org-1', 'claude', 'claude-opus-5', 'encrypted(old-key)', null]);
      expect(result.hasApiKey).toBe(true);
    });

    it('does not carry the old key across a provider switch, and requires a fresh one', async () => {
      query.mockResolvedValueOnce({
        rows: [{ provider: 'claude', model: null, api_key_encrypted: 'encrypted(old-key)', base_url: null }]
      });

      await expect(service.upsert('org-1', { provider: 'openai' })).rejects.toThrow(BadRequestException);
    });

    it('allows ollama with no API key when a base URL is supplied', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      query.mockResolvedValueOnce({ rows: [] });

      const result = await service.upsert('org-1', { provider: 'ollama', baseUrl: 'http://localhost:11434' });

      expect(encrypt).not.toHaveBeenCalled();
      expect(result).toEqual({ provider: 'ollama', model: null, baseUrl: 'http://localhost:11434', hasApiKey: false });
    });
  });

  describe('remove', () => {
    it('deletes the org row', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await service.remove('org-1');
      expect(query.mock.calls[0][0]).toContain('DELETE FROM llm_provider_configs');
      expect(query.mock.calls[0][1]).toEqual(['org-1']);
    });
  });

  describe('resolveForProject', () => {
    it('returns undefined when the project has no org', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.resolveForProject('proj-1')).resolves.toBeUndefined();
    });

    it('returns undefined when the org has no configured provider (backward-compat default)', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.resolveForProject('proj-1')).resolves.toBeUndefined();
    });

    it('resolves and decrypts the configured provider for the project’s org', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({
        rows: [{ provider: 'ollama', model: 'llama3.1', api_key_encrypted: null, base_url: 'http://localhost:11434' }]
      });

      await expect(service.resolveForProject('proj-1')).resolves.toEqual({
        provider: 'ollama',
        model: 'llama3.1',
        baseUrl: 'http://localhost:11434',
        apiKey: undefined
      });
    });

    it('decrypts a stored API key', async () => {
      query.mockResolvedValueOnce({ rows: [{ org_id: 'org-1' }] });
      query.mockResolvedValueOnce({
        rows: [{ provider: 'claude', model: null, api_key_encrypted: 'encrypted(sk-real)', base_url: null }]
      });

      const config = await service.resolveForProject('proj-1');

      expect(decrypt).toHaveBeenCalledWith('encrypted(sk-real)');
      expect(config?.apiKey).toBe('sk-real');
    });
  });
});
