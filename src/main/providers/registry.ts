/**
 * Provider Registry & Model Catalog.
 *
 * Central registry for installed AI providers and capability metadata.
 *
 * @module main/providers/registry
 */

import type { AIModelInfo, ProviderInfo } from '../../shared/types';
import type { AIProvider } from './types';

/**
 * Manages registered AI providers and exposes a unified Model Catalog.
 */
export class ProviderRegistry {
  private readonly providers = new Map<string, AIProvider>();
  private defaultProviderId: string | null = null;

  /**
   * Register a provider instance. The first registered provider becomes the fallback default.
   */
  register(provider: AIProvider): void {
    this.providers.set(provider.id, provider);
    if (!this.defaultProviderId) {
      this.defaultProviderId = provider.id;
    }
  }

  /**
   * Retrieve a provider by its stable ID.
   */
  get(id: string): AIProvider | undefined {
    return this.providers.get(id);
  }

  /**
   * Return all registered providers.
   */
  getAll(): AIProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Return only providers that currently have credentials configured.
   */
  async getConfigured(): Promise<AIProvider[]> {
    const results: AIProvider[] = [];
    for (const provider of this.providers.values()) {
      if (await provider.isConfigured()) {
        results.push(provider);
      }
    }
    return results;
  }

  /**
   * Return the first configured provider, or the registered default if none are configured yet.
   */
  async getDefault(): Promise<AIProvider | undefined> {
    const configured = await this.getConfigured();
    if (configured.length > 0) {
      if (this.defaultProviderId) {
        const preferred = configured.find((p) => p.id === this.defaultProviderId);
        if (preferred) return preferred;
      }
      return configured[0];
    }
    return this.defaultProviderId ? this.providers.get(this.defaultProviderId) : undefined;
  }

  /**
   * Return renderer-safe metadata for all registered providers (never includes secrets).
   */
  async getProviderInfos(): Promise<ProviderInfo[]> {
    const infos: ProviderInfo[] = [];
    for (const provider of this.providers.values()) {
      const configured = await provider.isConfigured();
      if (configured && provider.refreshModels) {
        await provider.refreshModels().catch(() => {});
      }
      infos.push({
        id: provider.id,
        name: provider.name,
        nameAr: provider.nameAr,
        description: provider.description,
        isConfigured: configured,
        website: provider.website,
        models: provider.getModels(),
        isLocal: Boolean(provider.isLocal),
        requiresApiKey: provider.requiresApiKey !== false,
      });
    }
    return infos;
  }

  /**
   * Aggregate all models across all registered providers (ModelCatalog foundation).
   */
  getModelCatalog(): AIModelInfo[] {
    const models: AIModelInfo[] = [];
    for (const provider of this.providers.values()) {
      models.push(...provider.getModels());
    }
    return models;
  }
}
