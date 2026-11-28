/**
 * AI Provider Interface and Request/Response Types.
 *
 * Defines the provider-independent contract required by Master Plan v3.0 (§6.1)
 * so chat, agent, memory, and UI remain decoupled from specific AI SDKs.
 *
 * @module main/providers/types
 */

import type { AIModelInfo, ChatMessage, TokenUsage } from '../../shared/types';

export interface ProviderMediaAttachment {
  mimeType: string;
  dataBase64: string;
}

export type ProviderImageAttachment = ProviderMediaAttachment;

export interface ProviderChatRequest {
  messages: ChatMessage[];
  images?: ProviderMediaAttachment[];
  audio?: ProviderMediaAttachment[];
  model?: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ProviderChatResponse {
  text: string;
  model: string;
  usage?: TokenUsage;
}

export interface AIProvider {
  readonly id: string;
  readonly name: string;
  readonly nameAr: string;
  readonly description: string;
  readonly website: string;
  readonly isLocal?: boolean;
  readonly requiresApiKey?: boolean;

  /** Whether valid credentials are currently stored for this provider. */
  isConfigured(): Promise<boolean>;

  /** Validate and securely store an API key for this provider. */
  configure(apiKey: string): Promise<boolean>;

  /** Remove stored credentials and clear cached client state. */
  removeCredentials(): Promise<void>;

  /** Return all supported models and their capability metadata. */
  getModels(): AIModelInfo[];

  /** Optional hook to refresh live model catalog from the provider API. */
  refreshModels?(): Promise<void>;

  /** Non-streaming completion. */
  chat(request: ProviderChatRequest): Promise<ProviderChatResponse>;

  /** Streaming completion with incremental chunk callback and AbortSignal support. */
  chatStream(
    request: ProviderChatRequest,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<ProviderChatResponse>;
}
