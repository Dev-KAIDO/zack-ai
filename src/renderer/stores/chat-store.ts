/**
 * Chat & Companion Store — Zustand state management for conversations,
 * AI streaming, provider/model selection, offline awareness, and pet settings.
 *
 * @module renderer/stores/chat-store
 */

import { create } from 'zustand';
import { buildCharacterSystemPrompt } from '../../shared/characters/catalog';
import i18n from '../i18n';
import type {
  ChatMessage,
  PetSettings,
  ProviderInfo,
  RoutingDecision,
  RoutingMode,
  RoutingPolicy,
  TokenUsage,
} from '../../shared/types';
import {
  addMessage,
  createConversation,
  deleteConversation as dbDeleteConversation,
  getAllConversations,
  getConversation,
  updateConversationTitle,
} from '../db/database';
import { useVoiceStore } from './voice-store';

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: number;
}

const DEFAULT_PET_SETTINGS: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
  activeCharacterId: 'zack',
  proactiveEnabled: true,
  humorEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: '23:00',
  quietHoursEnd: '07:00',
};

interface ChatState {
  currentConversationId: string | null;
  messages: ChatMessage[];
  conversations: ConversationSummary[];

  isStreaming: boolean;
  streamingText: string;
  currentRequestId: string | null;
  error: string | null;
  lastUsage: TokenUsage | null;
  lastRoute: RoutingDecision | null;

  providers: ProviderInfo[];
  routingMode: RoutingMode;
  routingPolicy: RoutingPolicy | null;
  selectedProviderId: string;
  selectedModelId: string;
  hasConfiguredProvider: boolean;
  hasLocalProvider: boolean;
  isOnline: boolean;

  petSettings: PetSettings;

  initialized: boolean;
  initialize: () => Promise<void>;
  loadConversations: () => Promise<void>;
  createNewChat: () => Promise<void>;
  loadConversation: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  sendMessage: (content: string) => Promise<boolean>;
  cancelStream: () => void;
  clearError: () => void;
  refreshProviders: () => Promise<void>;
  refreshRoutingPolicy: () => Promise<void>;
  setSelectedModel: (providerId: string, modelId: string) => void;
  setAutoRoutingMode: () => Promise<void>;
  loadPetSettings: () => Promise<void>;
  updatePetSettings: (patch: Partial<PetSettings>) => Promise<void>;
  resetPetPosition: () => Promise<void>;
}

let listenersAttached = false;

function deriveConversationTitle(firstMessage: string): string {
  const clean = firstMessage.replace(/\s+/g, ' ').trim();
  if (!clean) return 'محادثة جديدة';
  return clean.length > 32 ? `${clean.slice(0, 32)}...` : clean;
}

export const useChatStore = create<ChatState>((set, get) => ({
  currentConversationId: null,
  messages: [],
  conversations: [],

  isStreaming: false,
  streamingText: '',
  currentRequestId: null,
  error: null,
  lastUsage: null,
  lastRoute: null,

  providers: [],
  routingMode: 'auto',
  routingPolicy: null,
  selectedProviderId: 'auto',
  selectedModelId: 'gemini-2.5-flash',
  hasConfiguredProvider: false,
  hasLocalProvider: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

  petSettings: DEFAULT_PET_SETTINGS,

  initialized: false,

  initialize: async () => {
    if (!listenersAttached && typeof window !== 'undefined') {
      listenersAttached = true;

      window.addEventListener('online', () => set({ isOnline: true }));
      window.addEventListener('offline', () => set({ isOnline: false }));

      window.electronAPI?.chat.onPetSettingsChanged?.((petSettings) => {
        set({ petSettings });
      });

      window.electronAPI?.ai.onChunk(({ requestId, chunk }) => {
        const state = get();
        if (state.currentRequestId !== requestId) return;

        const wasEmpty = state.streamingText.length === 0;
        set({ streamingText: state.streamingText + chunk });

        if (wasEmpty) {
          window.electronAPI?.chat.updateState('talking');
        }
      });

      window.electronAPI?.ai.onComplete(async ({ requestId, fullText, usage, route }) => {
        const state = get();
        if (state.currentRequestId !== requestId) return;

        const convId = state.currentConversationId;
        const cleanText = fullText.trim() || state.streamingText.trim();

        set({
          isStreaming: false,
          streamingText: '',
          currentRequestId: null,
          lastUsage: usage ?? null,
          lastRoute: route ?? null,
        });

        if (convId && cleanText) {
          const botMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: cleanText,
            timestamp: Date.now(),
          };
          await addMessage(convId, botMsg);
          set((s) => ({ messages: [...s.messages, botMsg] }));
          await get().loadConversations();
        }

        window.electronAPI?.chat.updateMood('happy');
        if (cleanText) {
          const bubbleSnippet = cleanText.length > 48 ? `${cleanText.slice(0, 48)}...` : cleanText;
          window.electronAPI?.chat.showBubble(bubbleSnippet);

          const voiceState = useVoiceStore.getState();
          const petCfg = state.petSettings;
          if (
            voiceState.settings.autoSpeak &&
            !petCfg.muted &&
            petCfg.mode !== 'quiet' &&
            petCfg.mode !== 'hidden'
          ) {
            void voiceState.speakText(cleanText);
          }
        }
      });

      window.electronAPI?.ai.onError(({ requestId, error }) => {
        const state = get();
        if (state.currentRequestId !== requestId) return;

        set({
          isStreaming: false,
          streamingText: '',
          currentRequestId: null,
          error,
        });

        window.electronAPI?.chat.updateMood('sad');
      });
    }

    await Promise.all([
      get().loadConversations(),
      get().refreshProviders(),
      get().refreshRoutingPolicy(),
      get().loadPetSettings(),
    ]);
    set({ initialized: true });
  },

  loadConversations: async () => {
    const all = await getAllConversations();
    set({
      conversations: all.map((c) => ({
        id: c.id,
        title: c.title,
        updatedAt: c.updatedAt,
      })),
    });
  },

  createNewChat: async () => {
    const { isStreaming, cancelStream } = get();
    if (isStreaming) {
      cancelStream();
    }
    set({
      currentConversationId: null,
      messages: [],
      streamingText: '',
      error: null,
      lastUsage: null,
    });
    window.electronAPI?.chat.updateState('idle');
  },

  loadConversation: async (id: string) => {
    const { isStreaming, cancelStream } = get();
    if (isStreaming) {
      cancelStream();
    }
    const conv = await getConversation(id);
    if (!conv) return;

    set({
      currentConversationId: conv.id,
      messages: conv.messages,
      streamingText: '',
      error: null,
      lastUsage: null,
    });
  },

  deleteConversation: async (id: string) => {
    const { currentConversationId } = get();
    await dbDeleteConversation(id);
    if (currentConversationId === id) {
      set({
        currentConversationId: null,
        messages: [],
        streamingText: '',
        error: null,
      });
    }
    await get().loadConversations();
  },

  sendMessage: async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return false;

    const state = get();
    if (state.isStreaming) return false;

    const canSendOfflineLocal =
      state.hasLocalProvider &&
      (state.routingMode === 'auto' ||
        state.routingPolicy?.localOnly ||
        state.selectedProviderId === 'ollama');

    if (!state.isOnline && !canSendOfflineLocal) {
      set({ error: i18n.t('chat.errorOffline') });
      return false;
    }

    if (!state.hasConfiguredProvider) {
      set({ error: i18n.t('chat.errorMissingKey') });
      return false;
    }

    let convId = state.currentConversationId;
    const isFirstMessage = state.messages.length === 0;

    if (!convId) {
      const conv = await createConversation(
        deriveConversationTitle(trimmed),
        'playful',
        state.selectedModelId,
        state.selectedProviderId
      );
      convId = conv.id;
      set({ currentConversationId: convId });
    } else if (isFirstMessage) {
      await updateConversationTitle(convId, deriveConversationTitle(trimmed));
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };

    await addMessage(convId, userMsg);
    const updatedMessages = [...get().messages, userMsg];
    const requestId = crypto.randomUUID();

    set({
      messages: updatedMessages,
      isStreaming: true,
      streamingText: '',
      currentRequestId: requestId,
      error: null,
      lastUsage: null,
    });

    await get().loadConversations();
    window.electronAPI?.chat.updateState('thinking');

    const activeChar = state.petSettings.activeCharacterId ?? 'zack';
    const allowHumor =
      state.petSettings.humorEnabled !== false &&
      state.petSettings.mode !== 'focus' &&
      state.petSettings.mode !== 'quiet';

    let systemPrompt = buildCharacterSystemPrompt(activeChar, { allowHumor });
    try {
      const memApi = window.electronAPI?.memory;
      if (memApi) {
        const memSettings = await memApi.getSettings();
        if (
          memSettings.retrievalEnabled &&
          !memSettings.excludedConversationIds.includes(convId)
        ) {
          const hits = await memApi.searchRelevant(trimmed, 4);
          if (hits.length > 0) {
            const memLines = hits.map((m) => `- [${m.category}] ${m.title}: ${m.content}`);
            systemPrompt = `${systemPrompt}\n\n[Relevant Long-Term Memory]\n${memLines.join('\n')}`;
          }
        }
      }
    } catch {
      // Ignore memory lookup errors so chat delivery continues uninterrupted
    }

    window.electronAPI?.ai.sendMessage(requestId, updatedMessages, {
      providerId: state.routingMode === 'auto' ? 'auto' : state.selectedProviderId,
      model: state.routingMode === 'auto' ? undefined : state.selectedModelId,
      routingMode: state.routingMode,
      isOffline: !state.isOnline,
      systemPrompt,
    });

    return true;
  },

  cancelStream: () => {
    const { currentRequestId } = get();
    if (currentRequestId) {
      window.electronAPI?.ai.cancelMessage(currentRequestId);
    }
    set({
      isStreaming: false,
      streamingText: '',
      currentRequestId: null,
    });
    window.electronAPI?.chat.updateState('idle');
  },

  clearError: () => set({ error: null }),

  refreshProviders: async () => {
    const providers = (await window.electronAPI?.ai.getProviders()) ?? [];
    const configured = providers.some((p) => p.isConfigured);
    const hasLocal = providers.some((p) => Boolean(p.isLocal) && p.isConfigured);
    const currentId = get().selectedProviderId;
    const currentProvider =
      currentId === 'auto'
        ? undefined
        : providers.find((p) => p.id === currentId) ?? providers[0];

    let nextModelId = get().selectedModelId;
    if (currentProvider) {
      const hasModel = currentProvider.models.some((m) => m.id === nextModelId);
      if (!hasModel) {
        nextModelId =
          currentProvider.models.find((m) => m.isDefault)?.id ??
          currentProvider.models[0]?.id ??
          'gemini-2.5-flash';
      }
    }

    set({
      providers,
      hasConfiguredProvider: configured,
      hasLocalProvider: hasLocal,
      selectedProviderId: get().routingMode === 'auto' ? 'auto' : (currentProvider?.id ?? 'gemini'),
      selectedModelId: nextModelId,
    });
  },

  refreshRoutingPolicy: async () => {
    const policy = await window.electronAPI?.ai.getRoutingPolicy?.();
    if (!policy) return;
    set((s) => ({
      routingPolicy: policy,
      routingMode: policy.mode,
      selectedProviderId:
        policy.mode === 'auto'
          ? 'auto'
          : policy.manualProviderId || (s.selectedProviderId === 'auto' ? 'gemini' : s.selectedProviderId),
      selectedModelId: policy.mode === 'manual' && policy.manualModelId ? policy.manualModelId : s.selectedModelId,
    }));
  },

  setSelectedModel: (providerId: string, modelId: string) => {
    set({
      routingMode: 'manual',
      selectedProviderId: providerId,
      selectedModelId: modelId,
    });
    void window.electronAPI?.ai.updateRoutingPolicy?.({
      mode: 'manual',
      manualProviderId: providerId,
      manualModelId: modelId,
    });
  },

  setAutoRoutingMode: async () => {
    set({
      routingMode: 'auto',
      selectedProviderId: 'auto',
    });
    const policy = await window.electronAPI?.ai.updateRoutingPolicy?.({ mode: 'auto' });
    if (policy) {
      set({ routingPolicy: policy });
    }
  },

  loadPetSettings: async () => {
    const petSettings = await window.electronAPI?.chat.getPetSettings?.();
    if (petSettings) {
      set({ petSettings });
    }
  },

  updatePetSettings: async (patch: Partial<PetSettings>) => {
    const updated = await window.electronAPI?.chat.updatePetSettings?.(patch);
    if (updated) {
      set({ petSettings: updated });
    }
  },

  resetPetPosition: async () => {
    await window.electronAPI?.chat.resetPetPosition?.();
  },
}));
