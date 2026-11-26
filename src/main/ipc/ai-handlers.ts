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
import type { ChatMessage, ChatRequestOptions } from '../../shared/types';
import type { ProviderRegistry } from '../providers/registry';
import { validateSender } from './validator';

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
export function setupAIHandlers(registry: ProviderRegistry): void {
  const activeControllers = new Map<string, AbortController>();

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
    const provider = options?.providerId
      ? registry.get(options.providerId)
      : await registry.getDefault();

    if (!provider) {
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC.AI_CHAT_ERROR, {
          requestId,
          error: 'لا يوجد مزود ذكاء اصطناعي مسجل.',
        });
      }
      return;
    }

    if (!(await provider.isConfigured())) {
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC.AI_CHAT_ERROR, {
          requestId,
          error: 'لم يتم إعداد مفتاح API لهذا المزود بعد. افتح الإعدادات لإضافة المفتاح.',
        });
      }
      return;
    }

    // Cancel any previous request sharing the same ID
    activeControllers.get(requestId)?.abort();
    const controller = new AbortController();
    activeControllers.set(requestId, controller);

    const onWebContentsDestroyed = () => controller.abort();
    event.sender.once('destroyed', onWebContentsDestroyed);

    try {
      const response = await provider.chatStream(
        {
          messages: data.messages,
          model: options?.model,
          systemPrompt: options?.systemPrompt,
          temperature: options?.temperature,
          maxTokens: options?.maxTokens,
        },
        (chunk) => {
          if (!controller.signal.aborted && !event.sender.isDestroyed()) {
            event.sender.send(IPC.AI_CHAT_CHUNK, { requestId, chunk });
          }
        },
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
      const message = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء الاتصال بالذكاء الاصطناعي.';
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

  log.info('AI IPC handlers registered');
}
