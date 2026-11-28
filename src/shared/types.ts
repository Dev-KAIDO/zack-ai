/**
 * Shared type declarations for Zack AI.
 * Used across Main Process, Preload, and Renderer.
 */

// ══════════════════════════════════════════════════
// ── Window API (Renderer → Main) ──
// ══════════════════════════════════════════════════

export interface WindowAPI {
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  isMaximized: () => Promise<boolean>;
  onMaximizeChange: (callback: (isMaximized: boolean) => void) => () => void;
}

// ══════════════════════════════════════════════════
// ── Companion / Pet Control Types & Bridge ──
// ══════════════════════════════════════════════════

export type InteractionMode = 'normal' | 'focus' | 'playful' | 'quiet' | 'hidden';

export interface PetSettings {
  visible: boolean;
  mode: InteractionMode;
  muted: boolean;
  reducedMotion: boolean;
  position?: { x: number; y: number };
}

export interface ChatBridgeAPI {
  updateMood: (mood: string) => void;
  updateState: (state: string) => void;
  showBubble: (text: string) => void;
  getPetSettings: () => Promise<PetSettings>;
  updatePetSettings: (patch: Partial<PetSettings>) => Promise<PetSettings>;
  resetPetPosition: () => Promise<[number, number]>;
  onPetSettingsChanged: (callback: (settings: PetSettings) => void) => () => void;
}

// ══════════════════════════════════════════════════
// ── AI API (Renderer → Main) ──
// ══════════════════════════════════════════════════

export interface AIAPI {
  /** Send chat request — returns requestId for tracking */
  sendMessage: (requestId: string, messages: ChatMessage[], options?: ChatRequestOptions) => void;
  /** Cancel an in-progress chat request */
  cancelMessage: (requestId: string) => void;
  /** Listen for streaming text chunks */
  onChunk: (callback: (data: { requestId: string; chunk: string }) => void) => () => void;
  /** Listen for stream completion */
  onComplete: (callback: (data: {
    requestId: string;
    fullText: string;
    usage?: TokenUsage;
  }) => void) => () => void;
  /** Listen for stream errors */
  onError: (callback: (data: { requestId: string; error: string }) => void) => () => void;
  /** Configure a provider's API key — returns true if valid */
  configureProvider: (providerId: string, apiKey: string) => Promise<boolean>;
  /** Get list of available providers */
  getProviders: () => Promise<ProviderInfo[]>;
  /** Get models for a specific provider */
  getModels: (providerId: string) => Promise<AIModelInfo[]>;
  /** Check if a provider has a configured API key */
  getKeyStatus: (providerId: string) => Promise<boolean>;
  /** Remove a provider's stored API key */
  removeKey: (providerId: string) => Promise<void>;
}

// ══════════════════════════════════════════════════
// ── App API ──
// ══════════════════════════════════════════════════

export interface AppAPI {
  getVersion: () => Promise<string>;
  getName: () => Promise<string>;
}

// ══════════════════════════════════════════════════
// ── Electron API (exposed to Main Window) ──
// ══════════════════════════════════════════════════

export interface ElectronAPI {
  window: WindowAPI;
  chat: ChatBridgeAPI;
  ai: AIAPI;
  app: AppAPI;
}

// ══════════════════════════════════════════════════
// ── Pet Window API ──
// ══════════════════════════════════════════════════

export interface PetAPI {
  setIgnoreMouseEvents: (ignore: boolean, options?: { forward: boolean }) => void;
  setPosition: (x: number, y: number) => void;
  getPosition: () => Promise<[number, number]>;
  getScreenSize: () => Promise<{ width: number; height: number }>;
  focusMainWindow: () => void;
  getSettings: () => Promise<PetSettings>;
  onSettingsChanged: (callback: (settings: PetSettings) => void) => () => void;
  onMoodChanged: (callback: (mood: string) => void) => () => void;
  onStateChanged: (callback: (state: string) => void) => () => void;
  onBubbleText: (callback: (text: string) => void) => () => void;
}

// ── Augment Window ──
declare global {
  interface Window {
    electronAPI: ElectronAPI;
    petAPI: PetAPI;
  }
}

// ══════════════════════════════════════════════════
// ── Character States ──
// ══════════════════════════════════════════════════

export type CharacterState =
  | 'idle'
  | 'thinking'
  | 'talking'
  | 'listening'
  | 'happy'
  | 'sad'
  | 'excited'
  | 'sleeping'
  | 'dragging'
  | 'curious';

// ══════════════════════════════════════════════════
// ── Personality Modes ──
// ══════════════════════════════════════════════════

export type PersonalityMode =
  | 'playful'    // مرح
  | 'serious'    // جدي
  | 'sarcastic'  // ساخر
  | 'wise'       // حكيم
  | 'energetic'; // نشيط

// ══════════════════════════════════════════════════
// ── Chat Types ──
// ══════════════════════════════════════════════════

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  mood?: string;
  timestamp: number;
  attachments?: FileAttachment[];
  toolCalls?: ToolCall[];
}

export interface FileAttachment {
  name: string;
  type: string;
  size: number;
  path?: string;
  url?: string;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  status: 'pending' | 'running' | 'success' | 'error';
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  personality: PersonalityMode;
  createdAt: number;
  updatedAt: number;
  model?: string;
  providerId?: string;
}

// ══════════════════════════════════════════════════
// ── AI Provider Types ──
// ══════════════════════════════════════════════════

export interface ChatRequestOptions {
  model?: string;
  providerId?: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ProviderInfo {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  isConfigured: boolean;
  website: string;
  models: AIModelInfo[];
}

export interface AIModelInfo {
  id: string;
  name: string;
  provider: string;
  contextWindow: number;
  maxOutputTokens: number;
  capabilities: ModelCapabilities;
  isDefault?: boolean;
}

export interface ModelCapabilities {
  chat: boolean;
  vision: boolean;
  functionCalling: boolean;
  streaming: boolean;
  codeExecution: boolean;
}
