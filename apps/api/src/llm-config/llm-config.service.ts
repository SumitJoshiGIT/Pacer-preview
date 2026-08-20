import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import type { ProviderConfig } from '@aetherintel/shared';
import { PG_POOL } from '../database/database.module';
import { SHARED_CRYPTO, type SharedCryptoGateway } from '../common/shared-crypto.provider';
import { SHARED_LLM_CATALOG, type SharedLlmCatalogGateway } from './shared-llm-catalog.provider';
import { UpdateLlmConfigDto } from './dto/update-llm-config.dto';
import { LlmConfigSummary, SupportedProvider } from './interfaces/llm-config.interface';

interface LlmProviderConfigRow {
  provider: string;
  model: string | null;
  api_key_encrypted: string | null;
  base_url: string | null;
}

function toSummary(row: LlmProviderConfigRow): LlmConfigSummary {
  return {
    provider: row.provider as LlmConfigSummary['provider'],
    model: row.model,
    baseUrl: row.base_url,
    hasApiKey: row.api_key_encrypted !== null
  };
}

/**
 * Org-scoped bring-your-own-model config — one row per org (UNIQUE(org_id)),
 * mirroring slack_installations' per-org encrypted-credential precedent.
 * The single most important contract: an org with no row here gets exactly
 * the operator's env-based default behavior (resolveForProject returns
 * undefined, and packages/shared/src/llm/provider.ts's synthesizeAnswer
 * falls through to its own env lookup when config is undefined).
 */
@Injectable()
export class LlmConfigService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(SHARED_CRYPTO) private readonly crypto: SharedCryptoGateway,
    @Inject(SHARED_LLM_CATALOG) private readonly catalog: SharedLlmCatalogGateway
  ) {}

  listSupportedProviders(): SupportedProvider[] {
    return [...this.catalog.supportedProviders];
  }

  private async getRow(orgId: string): Promise<LlmProviderConfigRow | undefined> {
    const result = await this.pool.query<LlmProviderConfigRow>(
      `SELECT provider, model, api_key_encrypted, base_url FROM llm_provider_configs WHERE org_id = $1`,
      [orgId]
    );
    return result.rows[0];
  }

  async getForOrg(orgId: string): Promise<LlmConfigSummary | null> {
    const row = await this.getRow(orgId);
    return row ? toSummary(row) : null;
  }

  private requireProviderMeta(providerId: string): SupportedProvider {
    const meta = this.catalog.supportedProviders.find((p) => p.id === providerId);
    if (!meta) {
      throw new BadRequestException(`Unsupported provider: ${providerId}`);
    }
    return meta;
  }

  async upsert(orgId: string, dto: UpdateLlmConfigDto): Promise<LlmConfigSummary> {
    const meta = this.requireProviderMeta(dto.provider);
    const existing = await this.getRow(orgId);
    // Omitting apiKey means "leave it as-is" — but only when the provider
    // is unchanged; switching providers always requires a fresh credential
    // since the old encrypted key isn't valid for the new provider.
    const keepExistingKey = dto.apiKey === undefined && existing?.provider === dto.provider;

    if (meta.requiresApiKey && !dto.apiKey && !keepExistingKey) {
      throw new BadRequestException(`${meta.label} requires an API key`);
    }
    if (meta.requiresBaseUrl && !dto.baseUrl) {
      throw new BadRequestException(`${meta.label} requires a base URL`);
    }

    const apiKeyEncrypted = dto.apiKey
      ? this.crypto.encrypt(dto.apiKey)
      : keepExistingKey
        ? (existing?.api_key_encrypted ?? null)
        : null;

    await this.pool.query(
      `INSERT INTO llm_provider_configs (org_id, provider, model, api_key_encrypted, base_url)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (org_id) DO UPDATE SET
         provider = $2, model = $3, api_key_encrypted = $4, base_url = $5, updated_at = now()`,
      [orgId, dto.provider, dto.model ?? null, apiKeyEncrypted, dto.baseUrl ?? null]
    );

    return {
      provider: dto.provider,
      model: dto.model ?? null,
      baseUrl: dto.baseUrl ?? null,
      hasApiKey: apiKeyEncrypted !== null
    };
  }

  async remove(orgId: string): Promise<void> {
    await this.pool.query(`DELETE FROM llm_provider_configs WHERE org_id = $1`, [orgId]);
  }

  /** The runtime path RetrievalService consults per-query — undefined (not thrown) when the org has never configured BYOM. */
  async resolveForProject(projectId: string): Promise<ProviderConfig | undefined> {
    const orgResult = await this.pool.query<{ org_id: string }>(`SELECT org_id FROM projects WHERE id = $1`, [
      projectId
    ]);
    const orgId = orgResult.rows[0]?.org_id;
    if (!orgId) {
      return undefined;
    }

    const row = await this.getRow(orgId);
    if (!row) {
      return undefined;
    }

    return {
      provider: row.provider as ProviderConfig['provider'],
      model: row.model ?? undefined,
      baseUrl: row.base_url ?? undefined,
      apiKey: row.api_key_encrypted ? this.crypto.decrypt(row.api_key_encrypted) : undefined
    };
  }
}
