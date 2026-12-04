import { beforeEach, describe, expect, it, vi } from 'vitest';

const addedMessages: Array<{ conversationId: string; message: Record<string, unknown> }> = [];
const persistedDocs: Array<Record<string, unknown>> = [];

const deletedMessageIds: string[] = [];
const updatedMessages: Array<{ id: string; content: string }> = [];

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: '' }));
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(),
}));

vi.mock('../../src/renderer/db/database', () => ({
  createConversation: vi.fn(async (title: string) => ({
    id: 'conv-test-1',
    title,
    personality: 'playful',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  })),
  getConversation: vi.fn(),
  getAllConversations: vi.fn(async () => []),
  updateConversationTitle: vi.fn(async () => {}),
  addMessage: vi.fn(async (conversationId: string, message: Record<string, unknown>) => {
    addedMessages.push({ conversationId, message });
    return String(message.id);
  }),
  updateMessageContent: vi.fn(async (_convId: string, messageId: string, content: string) => {
    updatedMessages.push({ id: messageId, content });
  }),
  deleteMessagesByIds: vi.fn(async (_convId: string, ids: string[]) => {
    deletedMessageIds.push(...ids);
  }),
  deleteConversation: vi.fn(async () => {}),
  getAttachedDocsForConversation: vi.fn(async () => []),
  upsertAttachedDoc: vi.fn(async (doc: Record<string, unknown>) => {
    persistedDocs.push(doc);
  }),
  deleteAttachedDoc: vi.fn(async () => {}),
}));

import {
  resolveMessageSpeakerAttribution,
  useChatStore,
} from '../../src/renderer/stores/chat-store';
import { parseMarkdownBlocks } from '../../src/renderer/components/chat/MarkdownRenderer';
import { useDocumentStore } from '../../src/renderer/stores/document-store';
import { useVoiceStore } from '../../src/renderer/stores/voice-store';

describe('Phase 1 & 4 — Attribution, Toolbar Flows, Markdown, Voice Diagnostics & Errors', () => {
  beforeEach(() => {
    addedMessages.length = 0;
    persistedDocs.length = 0;
    deletedMessageIds.length = 0;
    updatedMessages.length = 0;
    vi.restoreAllMocks();
  });

  it('resolves saved speaker attribution and deterministic legacy fallback without inventing history', () => {
    const saved = resolveMessageSpeakerAttribution({
      characterId: 'mars',
      providerId: 'gemini',
      modelId: 'gemini-3.8-flash',
      modelName: 'Gemini 3.8 Flash',
    });
    expect(saved.characterId).toBe('mars');
    expect(saved.isLegacyFallback).toBe(false);
    expect(saved.providerId).toBe('gemini');
    expect(saved.modelName).toBe('Gemini 3.8 Flash');

    const legacy = resolveMessageSpeakerAttribution({});
    expect(legacy.characterId).toBe('earth');
    expect(legacy.isLegacyFallback).toBe(true);
  });

  it('captures character identity at request start, persists it across mid-stream companion switches, and passes it to auto-speak', async () => {
    let completeCb: ((payload: Record<string, unknown>) => Promise<void> | void) | null = null;
    const sentPayloads: Array<Record<string, unknown>> = [];
    const synthCalls: Array<Record<string, unknown>> = [];

    const mockWindow = {
      addEventListener: vi.fn(),
      electronAPI: {
        ai: {
          onChunk: vi.fn(() => () => {}),
          onComplete: vi.fn((cb) => {
            completeCb = cb;
            return () => {};
          }),
          onError: vi.fn(() => () => {}),
          sendMessage: vi.fn((requestId, _msgs, options) => {
            sentPayloads.push({ requestId, options });
          }),
          getProviders: vi.fn(async () => [
            {
              id: 'gemini',
              name: 'Gemini',
              nameAr: 'جيميني',
              description: '',
              website: '',
              isConfigured: true,
              models: [],
            },
          ]),
          getRoutingPolicy: vi.fn(async () => ({
            mode: 'auto',
            preferredProviderOrder: ['gemini'],
            allowFallback: true,
            localOnly: false,
            routeSensitiveToLocalOnly: true,
            allowCloudFallbackOnSensitive: false,
            perTaskPreferences: {},
            maxEstimatedCostUsdPerDay: 2,
            maxTokensPerDay: 500000,
          })),
        },
        chat: {
          updateState: vi.fn(),
          updateMood: vi.fn(),
          showBubble: vi.fn(),
          onPetSettingsChanged: vi.fn(() => () => {}),
          getPetSettings: vi.fn(async () => ({
            visible: true,
            mode: 'normal',
            muted: false,
            reducedMotion: false,
            activeCharacterId: 'mars',
          })),
          updatePetSettings: vi.fn(async (patch) => ({
            visible: true,
            mode: 'normal',
            muted: false,
            reducedMotion: false,
            activeCharacterId: 'earth',
            ...patch,
          })),
        },
        voice: {
          sendLipSync: vi.fn(),
          synthesize: vi.fn(async (req) => {
            synthCalls.push(req);
            return {
              providerId: 'browser-speech',
              mimeType: 'audio/speech-synthesis',
              useBrowserSpeechFallback: true,
              frames: [],
            };
          }),
        },
      },
    };

    vi.stubGlobal('window', mockWindow);
    vi.stubGlobal('navigator', { onLine: true });

    // Force fresh store state while attaching window listeners
    useVoiceStore.setState({
      settings: { ...useVoiceStore.getState().settings, autoSpeak: true },
    });
    await useChatStore.getState().initialize();
    useChatStore.setState({
      isOnline: true,
      isStreaming: false,
      petSettings: {
        ...useChatStore.getState().petSettings,
        activeCharacterId: 'mars',
        muted: false,
        mode: 'normal',
      },
    });

    const started = await useChatStore.getState().sendMessage('Explain escape velocity briefly');
    expect(started).toBe(true);
    expect(sentPayloads).toHaveLength(1);
    const reqId = String(sentPayloads[0].requestId);

    // Switch companion mid-stream from Mars -> Moon before response completes
    useChatStore.setState({
      petSettings: {
        ...useChatStore.getState().petSettings,
        activeCharacterId: 'moon',
      },
    });
    expect(useChatStore.getState().pendingRequestMeta?.characterId).toBe('mars');

    await completeCb?.({
      requestId: reqId,
      fullText: 'Escape velocity from Mars is about 5.03 km/s.',
      route: {
        providerId: 'gemini',
        modelId: 'gemini-3.8-flash',
        modelName: 'Gemini 3.8 Flash',
        isLocal: false,
        mode: 'auto',
        taskType: 'chat',
        sensitivity: 'standard',
        reason: 'Default',
        usedFallback: false,
        estimatedCostUsd: 0.001,
      },
    });

    const savedAssistant = addedMessages.find((m) => m.message.role === 'assistant')?.message;
    expect(savedAssistant?.characterId).toBe('mars');
    expect(savedAssistant?.providerId).toBe('gemini');
    expect(savedAssistant?.modelId).toBe('gemini-3.8-flash');
    expect(savedAssistant?.modelName).toBe('Gemini 3.8 Flash');

    // Auto-speak must pass the captured originating speaker ('mars'), not 'moon'
    expect(synthCalls).toHaveLength(1);
    expect(synthCalls[0].characterId).toBe('mars');
    expect(synthCalls[0].providerId).toBeUndefined();
  });

  it('surfaces visible errors when attachment picker throws or ingest mixes failed & valid files', async () => {
    vi.stubGlobal('window', {
      electronAPI: {
        docs: {
          pickFiles: vi.fn(async () => {
            throw new Error('Disk permission denied while picking attachments');
          }),
          parseBuffer: vi.fn(async ({ fileName }: { fileName: string }) => {
            if (fileName === 'broken.txt') {
              throw new Error('IPC parse timeout');
            }
            return {
              id: `ok-${fileName}`,
              fileName,
              mimeType: 'text/plain',
              byteLength: 11,
              kind: 'text',
              status: 'ready',
              extractedText: 'hello space',
            };
          }),
        },
      },
    });

    await useDocumentStore.getState().pickAndAttach('conv-attach', 'en');
    expect(useDocumentStore.getState().isParsingFiles).toBe(false);
    expect(useDocumentStore.getState().attachmentError).toContain('Disk permission denied');

    const mixedFiles = [
      {
        name: 'legacy.doc',
        type: 'application/msword',
        size: 1024,
        arrayBuffer: async () => new ArrayBuffer(8),
      },
      {
        name: 'broken.txt',
        type: 'text/plain',
        size: 100,
        arrayBuffer: async () => new ArrayBuffer(10),
      },
      {
        name: 'notes.txt',
        type: 'text/plain',
        size: 11,
        arrayBuffer: async () => new TextEncoder().encode('hello space').buffer,
      },
    ] as unknown as File[];

    useDocumentStore.setState({ byConv: {}, attachmentError: null });
    await useDocumentStore.getState().ingestFiles('conv-attach', mixedFiles, 'en');

    const stored = useDocumentStore.getState().getDocsForConv('conv-attach');
    expect(stored).toHaveLength(3);
    expect(stored.find((d) => d.fileName === 'legacy.doc')?.status).toBe('unsupported');
    expect(stored.find((d) => d.fileName === 'broken.txt')?.status).toBe('error');
    expect(stored.find((d) => d.fileName === 'broken.txt')?.error).toContain('IPC parse timeout');
    expect(stored.find((d) => d.fileName === 'notes.txt')?.status).toBe('ready');
    expect(useDocumentStore.getState().attachmentError).toContain('broken.txt');
  });

  it('surfaces visible voice errors and non-private diagnostics for empty STT results', async () => {
    vi.stubGlobal('window', {
      electronAPI: {
        chat: { updateState: vi.fn() },
        voice: {
          sendLipSync: vi.fn(),
          transcribe: vi.fn(async () => ({
            text: '   ',
            providerId: 'gemini-stt',
            isCloud: true,
          })),
        },
      },
    });

    // Simulate active recording without audio captured -> empty recording error
    useVoiceStore.setState({
      isRecording: true,
      error: null,
      diagnostics: [],
    });
    const nullResult = await useVoiceStore.getState().stopRecordingAndTranscribe('en');
    expect(nullResult).toBeNull();
    expect(useVoiceStore.getState().error).toContain('No microphone audio');
    const diags = useVoiceStore.getState().diagnostics;
    expect(diags.some((d) => d.stage === 'stt_error' && d.error === 'empty-audio')).toBe(true);
  });

  it('parses Markdown code fences, tables, lists, blockquotes, and headings safely (Phase 4)', () => {
    const md = [
      '# Space Notes',
      '',
      '> Gravity bends light.',
      '',
      '- Sun',
      '- Saturn',
      '',
      '| Body | Type |',
      '| --- | --- |',
      '| Neptune | Ice Giant |',
      '',
      '```ts',
      'const speed = 42;',
      '```',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.some((b) => b.kind === 'heading' && b.level === 1)).toBe(true);
    expect(blocks.some((b) => b.kind === 'quote')).toBe(true);
    expect(blocks.some((b) => b.kind === 'list' && b.items.length === 2)).toBe(true);
    expect(blocks.some((b) => b.kind === 'table' && b.rows[0][0] === 'Neptune')).toBe(true);
    expect(blocks.some((b) => b.kind === 'code' && b.language === 'ts' && b.code.includes('42'))).toBe(true);
  });

  it('supports regenerateResponse and editAndResendMessage without duplicating assistant turns', async () => {
    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal('window', {
      electronAPI: {
        chat: { updateState: vi.fn(), updateMood: vi.fn(), showBubble: vi.fn() },
        ai: {
          sendMessage: vi.fn((requestId, messages, opts) => {
            sentPayloads.push({ requestId, messages, opts });
          }),
          onChunk: vi.fn(() => () => {}),
          onComplete: vi.fn(() => () => {}),
          onError: vi.fn(() => () => {}),
          getProviders: vi.fn(async () => []),
          getRoutingPolicy: vi.fn(async () => null),
        },
        voice: { sendLipSync: vi.fn() },
      },
    });
    vi.stubGlobal('navigator', { onLine: true });

    useChatStore.setState({
      currentConversationId: 'conv-regen',
      isStreaming: false,
      isOnline: true,
      hasConfiguredProvider: true,
      hasLocalProvider: true,
      messages: [
        { id: 'u-1', role: 'user', content: 'First prompt', timestamp: 1000 },
        { id: 'a-1', role: 'assistant', content: 'Old answer', timestamp: 1005, characterId: 'saturn' },
      ],
    });

    const regenOk = await useChatStore.getState().regenerateResponse('a-1');
    expect(regenOk).toBe(true);
    expect(deletedMessageIds).toEqual(['a-1']);
    expect(useChatStore.getState().messages.map((m) => m.id)).toEqual(['u-1']);
    expect(sentPayloads).toHaveLength(1);

    // Edit & Resend updates user message in-place and resets streaming cleanly
    useChatStore.setState({
      isStreaming: false,
      messages: [
        { id: 'u-1', role: 'user', content: 'First prompt', timestamp: 1000 },
        { id: 'a-2', role: 'assistant', content: 'Second answer', timestamp: 2000, characterId: 'neptune' },
      ],
    });

    const editOk = await useChatStore.getState().editAndResendMessage('u-1', 'Updated prompt');
    expect(editOk).toBe(true);
    expect(updatedMessages).toEqual([{ id: 'u-1', content: 'Updated prompt' }]);
    expect(deletedMessageIds).toContain('a-2');
    expect(useChatStore.getState().messages).toHaveLength(1);
    expect(useChatStore.getState().messages[0].content).toBe('Updated prompt');
  });
});
