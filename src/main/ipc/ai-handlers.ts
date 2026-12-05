/**
 * AI Provider IPC Handlers.
 *
 * Bridges renderer chat and settings UI to the Main Process `ProviderRegistry`.
 * API keys and SDK calls never leave the Main Process.
 *
 * @module main/ipc/ai-handlers
 */

import { ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type {
  ChatMessage,
  ChatRequestOptions,
  DataSensitivity,
  RoutingPolicy,
  RoutingTaskType,
} from '../../shared/types';
import type { OllamaAdapter } from '../providers/adapters/ollama-adapter';
import type { ProviderRegistry } from '../providers/registry';
import type { ModelRouter } from '../providers/router';
import type { ProviderMediaAttachment } from '../providers/types';
import { runSafeWebSearch } from '../tools/web-research-tool';
import { validateSender } from './validator';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_CHAT_IMAGES = 4;
const MAX_CHAT_IMAGE_BASE64_LEN = 14_000_000;

function sanitizeImages(raw: unknown): ProviderMediaAttachment[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const clean: ProviderMediaAttachment[] = [];
  for (const item of raw.slice(0, MAX_CHAT_IMAGES)) {
    if (typeof item !== 'object' || item === null) continue;
    const mime = typeof (item as { mimeType?: unknown }).mimeType === 'string'
      ? (item as { mimeType: string }).mimeType.toLowerCase().replace('image/jpg', 'image/jpeg')
      : '';
    const dataBase64 = typeof (item as { dataBase64?: unknown }).dataBase64 === 'string'
      ? (item as { dataBase64: string }).dataBase64.trim()
      : '';
    if (!ALLOWED_IMAGE_MIMES.has(mime) || !dataBase64 || dataBase64.length > MAX_CHAT_IMAGE_BASE64_LEN) {
      continue;
    }
    clean.push({ mimeType: mime, dataBase64 });
  }
  return clean.length > 0 ? clean : undefined;
}

interface ChatRequestPayload {
  requestId: string;
  messages: ChatMessage[];
  options?: ChatRequestOptions;
}

function isValidChatMessages(messages: unknown): messages is ChatMessage[] {
  if (!Array.isArray(messages) || messages.length === 0) return false;
  return messages.every(
    (m) =>
      typeof m === 'object' &&
      m !== null &&
      typeof (m as ChatMessage).id === 'string' &&
      typeof (m as ChatMessage).content === 'string' &&
      ((m as ChatMessage).role === 'user' ||
        (m as ChatMessage).role === 'assistant' ||
        (m as ChatMessage).role === 'system')
  );
}

/**
 * Register IPC handlers for AI chat streaming and provider configuration.
 */
export function setupAIHandlers(
  registry: ProviderRegistry,
  deps?: { router?: ModelRouter; ollama?: OllamaAdapter }
): void {
  const activeControllers = new Map<string, AbortController>();
  const router = deps?.router;
  const ollama = deps?.ollama;

  ipcMain.on(IPC.AI_CHAT, async (event, payload: unknown) => {
    if (!validateSender(event)) return;

    const data = payload as Partial<ChatRequestPayload> | null;
    const requestId = typeof data?.requestId === 'string' ? data.requestId.trim() : '';

    if (!requestId || !isValidChatMessages(data?.messages)) {
      if (requestId && !event.sender.isDestroyed()) {
        event.sender.send(IPC.AI_CHAT_ERROR, {
          requestId,
          error: 'طلب المحادثة غير صالح.',
        });
      }
      return;
    }

    const options = data?.options;
    const explicitAuto = options?.routingMode === 'auto' || options?.providerId === 'auto';

    // Cancel any previous request sharing the same ID
    activeControllers.get(requestId)?.abort();
    const controller = new AbortController();
    activeControllers.set(requestId, controller);

    const onWebContentsDestroyed = () => controller.abort();
    event.sender.once('destroyed', onWebContentsDestroyed);

    try {
      const onChunk = (chunk: string) => {
        if (!controller.signal.aborted && !event.sender.isDestroyed()) {
          event.sender.send(IPC.AI_CHAT_CHUNK, { requestId, chunk });
        }
      };

      const safeImages = sanitizeImages(options?.images);
      const requireVision = Boolean(options?.requireVision || (safeImages && safeImages.length > 0));

      if (router) {
        const { response, decision } = await router.executeChatStream(
          {
            messages: data.messages,
            images: safeImages,
            model: explicitAuto ? undefined : options?.model,
            systemPrompt: options?.systemPrompt,
            temperature: options?.temperature,
            maxTokens: options?.maxTokens,
          },
          onChunk,
          {
            taskType:
              options?.taskType ??
              (requireVision ? 'vision' : options?.requireWeb ? 'web_research' : undefined),
            sensitivity: options?.sensitivity,
            requireTools: options?.requireTools,
            requireVision,
            requireWeb: options?.requireWeb,
            preferredProviderId: explicitAuto ? undefined : options?.providerId,
            preferredModelId: explicitAuto ? undefined : options?.model,
            modeOverride: explicitAuto ? 'auto' : options?.routingMode,
            isOffline: options?.isOffline,
          },
          controller.signal
        );

        if (!event.sender.isDestroyed()) {
          event.sender.send(IPC.AI_CHAT_DONE, {
            requestId,
            fullText: response.text,
            usage: response.usage,
            route: decision,
          });
        }
        return;
      }

      const provider =
        !explicitAuto && options?.providerId
          ? registry.get(options.providerId)
          : await registry.getDefault();

      if (!provider) {
        throw new Error('لا يوجد مزود ذكاء اصطناعي مسجل.');
      }
      if (!(await provider.isConfigured())) {
        throw new Error('لم يتم إعداد مفتاح API لهذا المزود بعد. افتح الإعدادات لإضافة المفتاح.');
      }

      const response = await provider.chatStream(
        {
          messages: data.messages,
          images: safeImages,
          model: options?.model,
          systemPrompt: options?.systemPrompt,
          temperature: options?.temperature,
          maxTokens: options?.maxTokens,
        },
        onChunk,
        controller.signal
      );

      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC.AI_CHAT_DONE, {
          requestId,
          fullText: response.text,
          usage: response.usage,
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء الاتصال بالذكاء الاصطناعي.';
      log.error(`[AI IPC] Stream failed for ${requestId}: ${message}`);
      if (!controller.signal.aborted && !event.sender.isDestroyed()) {
        event.sender.send(IPC.AI_CHAT_ERROR, { requestId, error: message });
      }
    } finally {
      activeControllers.delete(requestId);
      if (!event.sender.isDestroyed()) {
        event.sender.removeListener('destroyed', onWebContentsDestroyed);
      }
    }
  });

  ipcMain.on(IPC.AI_CHAT_CANCEL, (event, requestId: unknown) => {
    if (!validateSender(event)) return;
    if (typeof requestId !== 'string') return;
    const controller = activeControllers.get(requestId);
    if (controller) {
      controller.abort();
      activeControllers.delete(requestId);
      log.info(`[AI IPC] Cancelled request ${requestId}`);
    }
  });

  ipcMain.handle(IPC.AI_CONFIGURE, async (event, providerId: unknown, apiKey: unknown) => {
    if (!validateSender(event)) return false;
    if (typeof providerId !== 'string' || typeof apiKey !== 'string') return false;

    const provider = registry.get(providerId);
    if (!provider) return false;
    return provider.configure(apiKey);
  });

  ipcMain.handle(IPC.AI_GET_PROVIDERS, async (event) => {
    if (!validateSender(event)) return [];
    return registry.getProviderInfos();
  });

  ipcMain.handle(IPC.AI_GET_MODELS, (event, providerId: unknown) => {
    if (!validateSender(event)) return [];
    if (typeof providerId !== 'string') return [];
    return registry.get(providerId)?.getModels() ?? [];
  });

  ipcMain.handle(IPC.AI_GET_KEY_STATUS, async (event, providerId: unknown) => {
    if (!validateSender(event)) return false;
    if (typeof providerId !== 'string') return false;
    const provider = registry.get(providerId);
    return provider ? provider.isConfigured() : false;
  });

  ipcMain.handle(IPC.AI_REMOVE_KEY, async (event, providerId: unknown) => {
    if (!validateSender(event)) return;
    if (typeof providerId !== 'string') return;
    const provider = registry.get(providerId);
    if (provider) {
      await provider.removeCredentials();
    }
  });

  ipcMain.handle(IPC.AI_GET_ROUTING_POLICY, (event) => {
    if (!validateSender(event) || !router) return null;
    return router.getPolicy();
  });

  ipcMain.handle(IPC.AI_UPDATE_ROUTING_POLICY, (event, patch: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (!router) throw new Error('Model router unavailable');
    if (!patch || typeof patch !== 'object') {
      throw new Error('Invalid routing policy payload');
    }
    return router.updatePolicy(patch as Partial<RoutingPolicy>);
  });

  ipcMain.handle(IPC.AI_GET_USAGE, (event) => {
    if (!validateSender(event) || !router) return null;
    return router.getUsage();
  });

  ipcMain.handle(IPC.AI_RESET_USAGE, (event) => {
    if (!validateSender(event) || !router) return null;
    return router.resetUsage();
  });

  ipcMain.handle(
    IPC.AI_PREVIEW_ROUTE,
    async (
      event,
      input: {
        taskType?: RoutingTaskType;
        prompt?: string;
        sensitivity?: DataSensitivity;
        requireVision?: boolean;
        requireTools?: boolean;
        requireWeb?: boolean;
      }
    ) => {
      if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
      if (!router) throw new Error('Model router unavailable');
      return router.previewRoute(input ?? {});
    }
  );

  ipcMain.handle(IPC.AI_WEB_SEARCH, async (event, query: unknown, maxResults?: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanQuery) {
      throw new Error('استعلام البحث على الويب فارغ.');
    }
    const safeLimit =
      typeof maxResults === 'number' && Number.isFinite(maxResults) ? maxResults : 4;
    return runSafeWebSearch(cleanQuery, safeLimit);
  });

  ipcMain.handle(IPC.OLLAMA_GET_STATUS, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (!ollama) return null;
    return ollama.refreshStatus();
  });

  ipcMain.handle(IPC.OLLAMA_SET_ENDPOINT, async (event, endpoint: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (!ollama || typeof endpoint !== 'string') throw new Error('Invalid Ollama endpoint');
    return ollama.setEndpoint(endpoint);
  });

  ipcMain.handle(IPC.OLLAMA_REFRESH_MODELS, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (!ollama) return null;
    return ollama.refreshStatus();
  });

  log.info('AI IPC handlers registered');
}
