/**
 * Chat & Companion Store — Zustand state management for conversations,
 * AI streaming, provider/model selection, offline awareness, and pet settings.
 *
 * @module renderer/stores/chat-store
 */

import { create } from 'zustand';
import { buildCharacterSystemPrompt } from '../../shared/characters/catalog';
import {
  extractMemoryCandidates,
  type MemoryCandidateSuggestion,
} from '../../shared/memory/candidate-extractor';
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
import { useDocumentStore } from './document-store';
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
  activeCharacterId: 'earth',
  qualityTier: 'auto',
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

  knowledgeEnabled: boolean;
  visionConsentGranted: boolean;
  pendingKnowledgeSources: Array<{ fileName: string; filePath: string; lineRange: string }>;
  pendingMemoryCandidates: MemoryCandidateSuggestion[];
  lastTurnUserText: string;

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
  setKnowledgeEnabled: (enabled: boolean) => void;
  grantVisionConsent: () => void;
  approveMemoryCandidate: (
    candidateId: string,
    override?: { title?: string; content?: string }
  ) => Promise<boolean>;
  dismissMemoryCandidate: (candidateId: string) => void;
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
  selectedModelId: 'gemini-3.8-flash',
  hasConfiguredProvider: false,
  hasLocalProvider: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

  knowledgeEnabled: true,
  visionConsentGranted: false,
  pendingKnowledgeSources: [],
  pendingMemoryCandidates: [],
  lastTurnUserText: '',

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
          const sourcesSnapshot =
            state.pendingKnowledgeSources.length > 0 ? [...state.pendingKnowledgeSources] : undefined;
          const botMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: cleanText,
            timestamp: Date.now(),
            knowledgeSources: sourcesSnapshot,
          };
          await addMessage(convId, botMsg);
          set((s) => ({
            messages: [...s.messages, botMsg],
            pendingKnowledgeSources: [],
          }));
          await get().loadConversations();

          // Opt-in post-chat memory candidate extraction (never saved silently without user click)
          try {
            const memApi = window.electronAPI?.memory;
            const turnText = get().lastTurnUserText;
            if (memApi && turnText) {
              const memSettings = await memApi.getSettings();
              if (
                memSettings.captureEnabled &&
                !memSettings.excludedConversationIds.includes(convId)
              ) {
                const existing = await memApi.list();
                const candidates = extractMemoryCandidates({
                  userText: turnText,
                  conversationId: convId,
                  existingContents: existing.map((e) => e.content),
                });
                if (candidates.length > 0) {
                  set({ pendingMemoryCandidates: candidates });
                }
              }
            }
          } catch {
            // Ignore extraction failures cleanly
          }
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
      pendingKnowledgeSources: [],
      pendingMemoryCandidates: [],
    });
    await useDocumentStore.getState().loadConversationDocs(null);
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
      pendingKnowledgeSources: [],
      pendingMemoryCandidates: [],
    });
    await useDocumentStore.getState().loadConversationDocs(conv.id);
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
        pendingKnowledgeSources: [],
        pendingMemoryCandidates: [],
      });
      await useDocumentStore.getState().loadConversationDocs(null);
    }
    await get().loadConversations();
  },

  sendMessage: async (content: string) => {
    const trimmed = content.trim();
    const docStore = useDocumentStore.getState();
    const currentDocs = docStore.getDocsForConv(get().currentConversationId);
    const hasReadyAttachments = currentDocs.some((d) => d.status === 'ready');

    if (!trimmed && !hasReadyAttachments) return false;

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
    const displayContent = trimmed || currentDocs.map((d) => d.fileName).join(', ');

    if (!convId) {
      const conv = await createConversation(
        deriveConversationTitle(displayContent),
        'playful',
        state.selectedModelId,
        state.selectedProviderId
      );
      convId = conv.id;
      set({ currentConversationId: convId });
      await docStore.promoteDraftDocs(convId);
    } else if (isFirstMessage) {
      await updateConversationTitle(convId, deriveConversationTitle(displayContent));
    }

    const attachmentMeta = useDocumentStore
      .getState()
      .getDocsForConv(convId)
      .filter((d) => d.status === 'ready')
      .map((d) => ({
        id: d.id,
        name: d.fileName,
        type: d.mimeType,
        size: d.byteLength,
        kind: d.kind,
        status: d.status,
        itemCount: d.itemCount ?? d.numPages,
        truncated: d.truncated,
      }));

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed || i18n.t('chat.analyzeAttachmentsDefaultPrompt'),
      timestamp: Date.now(),
      attachments: attachmentMeta.length > 0 ? attachmentMeta : undefined,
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
      pendingKnowledgeSources: [],
      pendingMemoryCandidates: [],
      lastTurnUserText: userMsg.content,
    });

    await get().loadConversations();
    window.electronAPI?.chat.updateState('thinking');

    const activeChar = state.petSettings.activeCharacterId ?? 'earth';
    const allowHumor =
      state.petSettings.humorEnabled !== false &&
      state.petSettings.mode !== 'focus' &&
      state.petSettings.mode !== 'quiet';
    const activeLang: 'ar' | 'en' = i18n.language === 'en' ? 'en' : 'ar';

    let systemPrompt = buildCharacterSystemPrompt(activeChar, {
      allowHumor,
      language: activeLang,
    });

    // 1. Long-term Personal Memory lookup (strictly separate from Knowledge Base)
    try {
      const memApi = window.electronAPI?.memory;
      if (memApi) {
        const memSettings = await memApi.getSettings();
        if (
          memSettings.retrievalEnabled &&
          !memSettings.excludedConversationIds.includes(convId)
        ) {
          const hits = await memApi.searchRelevant(userMsg.content, 4);
          if (hits.length > 0) {
            const memLines = hits.map((m) => `- [${m.category}] ${m.title}: ${m.content}`);
            systemPrompt = `${systemPrompt}\n\n[Relevant Long-Term Memory]\n${memLines.join('\n')}`;
          }
        }
      }
    } catch {
      // Ignore memory lookup errors so chat delivery continues uninterrupted
    }

    // 2. Indexed Local Knowledge Base RAG lookup (opt-in / threshold-gated, AUD-017)
    let matchedKnowledge: Array<{ fileName: string; filePath: string; lineRange: string }> = [];
    if (state.knowledgeEnabled) {
      try {
        const kbApi = window.electronAPI?.knowledge;
        if (kbApi) {
          const kbHits = await kbApi.search(userMsg.content, 4);
          if (kbHits.length > 0) {
            matchedKnowledge = kbHits.map((h) => ({
              fileName: h.fileName,
              filePath: h.filePath,
              lineRange: h.lineRange,
            }));
            const kbLines = kbHits.map(
              (h) => `- [${h.fileName} ${h.lineRange}] (${h.filePath}): ${h.snippet}`
            );
            systemPrompt = `${systemPrompt}\n\n[Local Knowledge Base References]\nCite file names and line ranges when using these local sources:\n${kbLines.join('\n')}`;
          }
        }
      } catch {
        // Ignore knowledge search error
      }
    }

    // 3. Conversation Attachments + Document-Level PDF Retrieval
    const attachmentContext = useDocumentStore
      .getState()
      .buildPromptContext(convId, userMsg.content);

    if (attachmentContext.contextBlock) {
      systemPrompt = `${systemPrompt}\n\n[Attached Conversation Context]\n${attachmentContext.contextBlock}`;
    }

    if (matchedKnowledge.length > 0) {
      set({ pendingKnowledgeSources: matchedKnowledge });
    }

    const requireVision = attachmentContext.images.length > 0;
    const inferredTask = requireVision
      ? 'vision'
      : attachmentContext.hasDocuments
        ? 'document_analysis'
        : undefined;

    window.electronAPI?.ai.sendMessage(requestId, updatedMessages, {
      providerId: state.routingMode === 'auto' ? 'auto' : state.selectedProviderId,
      model: state.routingMode === 'auto' ? undefined : state.selectedModelId,
      routingMode: state.routingMode,
      taskType: inferredTask,
      requireVision,
      images: attachmentContext.images.length > 0 ? attachmentContext.images : undefined,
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
          'gemini-3.8-flash';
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

  setKnowledgeEnabled: (enabled) => set({ knowledgeEnabled: enabled }),

  grantVisionConsent: () => set({ visionConsentGranted: true }),

  approveMemoryCandidate: async (candidateId, override) => {
    const candidate = get().pendingMemoryCandidates.find((c) => c.id === candidateId);
    if (!candidate) return false;
    try {
      const created = await window.electronAPI?.memory?.create({
        category: candidate.category,
        title: override?.title?.trim() || candidate.title,
        content: override?.content?.trim() || candidate.content,
        source: 'chat_curated',
        conversationId: candidate.conversationId,
      });
      if (!created) return false;
      set((s) => ({
        pendingMemoryCandidates: s.pendingMemoryCandidates.filter((c) => c.id !== candidateId),
      }));
      return true;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to save suggested memory.' });
      return false;
    }
  },

  dismissMemoryCandidate: (candidateId) => {
    set((s) => ({
      pendingMemoryCandidates: s.pendingMemoryCandidates.filter((c) => c.id !== candidateId),
    }));
  },
}));
