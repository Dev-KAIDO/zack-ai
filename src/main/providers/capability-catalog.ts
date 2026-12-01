/**
 * Provider Model Capability Catalog & Verification Helpers (AUD-001)
 *
 * Catalog Revision: 2026-11
 *
 * Centralizes accurate per-model capabilities instead of assigning blanket
 * `vision: true` / `functionCalling: true` / `codeExecution: true` flags
 * based solely on provider names.
 *
 * @module main/providers/capability-catalog
 */

import type { AIModelInfo, ModelCapabilities } from '../../shared/types';

export const CAPABILITY_CATALOG_DATED = '2026-11';

export function formatFriendlyModelName(rawId: string, displayName?: string): string {
  const cleanId = rawId.replace(/^models\//, '').trim();
  const candidate = displayName?.trim();
  if (candidate && candidate.toLowerCase() !== cleanId.toLowerCase()) {
    return candidate;
  }

  // Turn e.g. "gpt-4o-mini" -> "GPT-4o Mini", "gemini-3.8-flash" -> "Gemini 3.8 Flash"
  return cleanId
    .replace(/:/g, ' ')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === 'gpt') return 'GPT';
      if (lower === 'o3' || lower === 'o4') return lower;
      if (lower === '4o') return '4o';
      if (/^\d/.test(part) || /^v\d/i.test(part)) return part;
      if (lower === 'mini' || lower === 'nano' || lower === 'flash' || lower === 'pro' || lower === 'lite' || lower === 'latest' || lower === 'preview' || lower === 'haiku' || lower === 'sonnet' || lower === 'opus' || lower === 'gemini' || lower === 'claude' || lower === 'llama' || lower === 'qwen' || lower === 'mistral' || lower === 'llava' || lower === 'gemma') {
        return lower[0].toUpperCase() + lower.slice(1);
      }
      return part[0].toUpperCase() + part.slice(1);
    })
    .join(' ');
}

export function resolveGeminiCapabilities(
  modelId: string,
  supportedActions?: string[]
): ModelCapabilities {
  const lower = modelId.replace(/^models\//, '').toLowerCase().trim();
  const isGemma = lower.startsWith('gemma');
  const isGemma3Vision = /^gemma-?3-(?:4b|12b|27b)/i.test(lower);
  const isThinkingExperimental = /thinking-exp|gemini-2\.0-flash-thinking/i.test(lower);
  const isLite = /flash-lite|8b/i.test(lower);
  const isLegacyPro = /^gemini-1\.0-pro$/i.test(lower);
  const isProOrHigh = /(pro|thinking)/i.test(lower);
  const isFlash = /flash/i.test(lower);

  const supportsGenerate =
    !Array.isArray(supportedActions) ||
    supportedActions.length === 0 ||
    supportedActions.includes('generateContent');

  const supportsVision = isGemma ? isGemma3Vision : !isLegacyPro;
  const supportsTools = !isGemma && !isThinkingExperimental && !isLegacyPro;
  const supportsCodeExec =
    !isGemma &&
    !isThinkingExperimental &&
    !isLite &&
    !isLegacyPro &&
    /(gemini-3|gemini-2\.5|gemini-flash-latest|gemini-pro-latest)/i.test(lower);

  return {
    chat: supportsGenerate,
    vision: supportsVision,
    functionCalling: supportsTools,
    streaming: supportsGenerate,
    codeExecution: supportsCodeExec,
    reasoningTier: isProOrHigh ? 'high' : 'standard',
    latencyTier: isFlash ? 'fast' : 'medium',
    costTier: isProOrHigh ? 'premium' : 'economy',
    estimatedCostPer1MTokensUsd: isProOrHigh ? 6.0 : isLite ? 0.25 : 0.45,
    isLocal: false,
  };
}

export const CURATED_OPENAI_CATALOG: AIModelInfo[] = [
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 0.35,
      isLocal: false,
    },
    isDefault: true,
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'balanced',
      estimatedCostPer1MTokensUsd: 5.0,
      isLocal: false,
    },
  },
  {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'openai',
    contextWindow: 1_047_576,
    maxOutputTokens: 32_768,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 0.8,
      isLocal: false,
    },
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'openai',
    contextWindow: 1_047_576,
    maxOutputTokens: 32_768,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'balanced',
      estimatedCostPer1MTokensUsd: 4.0,
      isLocal: false,
    },
  },
  {
    id: 'o3-mini',
    name: 'o3 Mini (Reasoning)',
    provider: 'openai',
    contextWindow: 200_000,
    maxOutputTokens: 65_536,
    capabilities: {
      chat: true,
      vision: false,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'balanced',
      estimatedCostPer1MTokensUsd: 2.2,
      isLocal: false,
    },
  },
  {
    id: 'o4-mini',
    name: 'o4 Mini (Reasoning & Vision)',
    provider: 'openai',
    contextWindow: 200_000,
    maxOutputTokens: 65_536,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'balanced',
      estimatedCostPer1MTokensUsd: 2.2,
      isLocal: false,
    },
  },
];

export const CURATED_ANTHROPIC_CATALOG: AIModelInfo[] = [
  {
    id: 'claude-3-5-haiku-latest',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 1.6,
      isLocal: false,
    },
    isDefault: true,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    name: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'premium',
      estimatedCostPer1MTokensUsd: 7.5,
      isLocal: false,
    },
  },
  {
    id: 'claude-sonnet-4-0',
    name: 'Claude Sonnet 4',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'premium',
      estimatedCostPer1MTokensUsd: 7.5,
      isLocal: false,
    },
  },
];

/**
 * Filter a live `/models` ID list against curated capability records
 * so unknown/non-chat/embedding models never appear with guessed capabilities.
 */
export function filterCatalogByDiscoveredIds(
  curated: AIModelInfo[],
  discoveredIds: string[],
  defaultIdsWhenEmpty: string[]
): AIModelInfo[] {
  const idSet = new Set(discoveredIds.map((x) => x.trim().toLowerCase()).filter(Boolean));
  if (idSet.size === 0) {
    const base = curated.filter((m) => defaultIdsWhenEmpty.includes(m.id));
    return (base.length > 0 ? base : curated).map((m, i) => ({ ...m, isDefault: i === 0 }));
  }

  const matched = curated.filter((m) => idSet.has(m.id.toLowerCase()));
  if (matched.length > 0) {
    return matched.map((m, i) => ({ ...m, isDefault: i === 0 }));
  }

  const base = curated.filter((m) => defaultIdsWhenEmpty.includes(m.id));
  return (base.length > 0 ? base : curated).map((m, i) => ({ ...m, isDefault: i === 0 }));
}

export interface OllamaShowMetadata {
  capabilities?: string[];
  contextLength?: number;
}

export function resolveOllamaCapabilities(
  modelName: string,
  showMeta?: OllamaShowMetadata
): AIModelInfo {
  const lower = modelName.toLowerCase().trim();
  const explicitCaps = Array.isArray(showMeta?.capabilities)
    ? showMeta.capabilities.map((c) => c.toLowerCase())
    : null;

  const isDeepSeekReasoning = /deepseek-r1/i.test(lower);
  const supportsVision = explicitCaps
    ? explicitCaps.includes('vision')
    : /(llava|bakllava|moondream|minicpm-v|qwen2\.5vl|qwen2-vl|llama3\.2-vision|gemma3:(?:4b|12b|27b))/i.test(
        lower
      );

  const supportsTools = explicitCaps
    ? explicitCaps.includes('tools')
    : !isDeepSeekReasoning &&
      /(qwen2\.5|qwen3|llama3\.1|llama3\.2|llama3\.3|mistral|command-r)/i.test(lower) &&
      !supportsVision;

  const isReasoningHeavy = /(deepseek-r1|qwen|70b|32b|14b|codellama)/i.test(lower);
  const ctx =
    typeof showMeta?.contextLength === 'number' && showMeta.contextLength >= 2048
      ? showMeta.contextLength
      : 32_768;

  return {
    id: modelName,
    name: `${formatFriendlyModelName(modelName)} (Local)`,
    provider: 'ollama',
    contextWindow: ctx,
    maxOutputTokens: Math.min(8_192, Math.floor(ctx / 4)),
    capabilities: {
      chat: true,
      vision: supportsVision,
      functionCalling: supportsTools,
      streaming: true,
      codeExecution: false,
      reasoningTier: isReasoningHeavy ? 'high' : 'standard',
      latencyTier: 'medium',
      costTier: 'free_local',
      estimatedCostPer1MTokensUsd: 0,
      isLocal: true,
    },
  };
}
