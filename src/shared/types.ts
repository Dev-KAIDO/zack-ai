/**
 * Shared type declarations for Zack AI.
 * Used across Main Process, Preload, and Renderer.
 */

import type { CharacterId } from './characters/catalog';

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
  activeCharacterId?: CharacterId;
  proactiveEnabled?: boolean;
  humorEnabled?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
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
  sendMessage: (requestId: string, messages: ChatMessage[], options?: ChatRequestOptions) => void;
  cancelMessage: (requestId: string) => void;
  onChunk: (callback: (data: { requestId: string; chunk: string }) => void) => () => void;
  onComplete: (callback: (data: {
    requestId: string;
    fullText: string;
    usage?: TokenUsage;
  }) => void) => () => void;
  onError: (callback: (data: { requestId: string; error: string }) => void) => () => void;
  configureProvider: (providerId: string, apiKey: string) => Promise<boolean>;
  getProviders: () => Promise<ProviderInfo[]>;
  getModels: (providerId: string) => Promise<AIModelInfo[]>;
  getKeyStatus: (providerId: string) => Promise<boolean>;
  removeKey: (providerId: string) => Promise<void>;
}

// ══════════════════════════════════════════════════
// ── Agent Runtime, Tools & Security Types ──
// ══════════════════════════════════════════════════

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type AgentTaskStatus =
  | 'queued'
  | 'planning'
  | 'awaiting_approval'
  | 'running'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'paused'
  | 'needs_user_input'
  | 'interrupted';

export interface ApprovedRoot {
  id: string;
  path: string;
  addedAt: number;
}

export interface AgentApprovalRequest {
  id: string;
  taskId: string;
  stepId: string;
  toolName: string;
  riskLevel: RiskLevel;
  summary: string;
  preview: string;
  args: Record<string, unknown>;
  createdAt: number;
}

export interface AgentStepRecord {
  id: string;
  index: number;
  title: string;
  toolName?: string;
  args?: Record<string, unknown>;
  riskLevel: RiskLevel;
  status: 'pending' | 'awaiting_approval' | 'running' | 'verifying' | 'completed' | 'failed' | 'rejected' | 'skipped';
  expectedOutcome: string;
  actualOutcome?: string;
  verified?: boolean;
  error?: string;
  rollbackId?: string;
  startedAt?: number;
  finishedAt?: number;
}

export interface AgentTask {
  id: string;
  goal: string;
  status: AgentTaskStatus;
  createdAt: number;
  updatedAt: number;
  maxSteps: number;
  timeoutMs: number;
  steps: AgentStepRecord[];
  pendingApproval?: AgentApprovalRequest;
  summaryReport?: string;
  error?: string;
  providerId?: string;
  model?: string;
}

export interface RollbackEntry {
  id: string;
  taskId: string;
  operation: 'create' | 'modify' | 'move' | 'delete';
  targetPath: string;
  secondaryPath?: string;
  reversible: boolean;
  reasonIfIrreversible?: string;
  undone: boolean;
  createdAt: number;
  undoneAt?: number;
}

export interface AuditEvent {
  id: string;
  timestamp: number;
  taskId?: string;
  category: 'permission' | 'tool' | 'approval' | 'rollback' | 'task' | 'computer_use';
  action: string;
  riskLevel: RiskLevel;
  outcome: 'allowed' | 'denied' | 'success' | 'error' | 'cancelled';
  detail: string;
}

export interface AgentAPI {
  startTask: (goal: string, options?: { model?: string; providerId?: string; maxSteps?: number }) => Promise<AgentTask>;
  cancelTask: (taskId: string) => Promise<void>;
  respondApproval: (taskId: string, approvalId: string, approved: boolean) => Promise<void>;
  getTasks: () => Promise<AgentTask[]>;
  onTaskUpdated: (callback: (task: AgentTask) => void) => () => void;
  getApprovedRoots: () => Promise<ApprovedRoot[]>;
  pickAndAddApprovedRoot: () => Promise<ApprovedRoot | null>;
  removeApprovedRoot: (rootId: string) => Promise<ApprovedRoot[]>;
  getRollbacks: () => Promise<RollbackEntry[]>;
  undoRollback: (rollbackId: string) => Promise<{ success: boolean; message: string }>;
  getAuditLog: () => Promise<AuditEvent[]>;
}

// ══════════════════════════════════════════════════
// ── Computer Assistance & Screen Understanding ──
// ══════════════════════════════════════════════════

export type ObservationMode = 'off' | 'one_time' | 'window_session' | 'screen_session';

export interface CaptureSourceInfo {
  id: string;
  name: string;
  type: 'window' | 'screen';
  thumbnailDataUrl: string;
}

export interface UIElementBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UIElementInfo {
  id: string;
  name: string;
  controlType: string;
  automationId?: string;
  bounds: UIElementBounds;
  isEnabled: boolean;
  isPassword: boolean;
}

export interface ObservationSessionState {
  active: boolean;
  paused: boolean;
  mode: ObservationMode;
  sourceId?: string;
  sourceName?: string;
  includeAccessibility: boolean;
  startedAt?: number;
  expiresAt?: number;
  lastCaptureAt?: number;
}

export interface CapturedScreenContext {
  captureId: string;
  sourceId: string;
  sourceName: string;
  capturedAt: number;
  imageDataUrl: string;
  width: number;
  height: number;
  accessibilityElements?: UIElementInfo[];
  redactedPasswordFieldsCount?: number;
}

export type ComputerActionKind = 'focus_window' | 'click_element' | 'type_text' | 'scroll_window';

export interface ProposedComputerAction {
  id: string;
  kind: ComputerActionKind;
  riskLevel: RiskLevel;
  targetSourceId: string;
  targetWindowName: string;
  elementName?: string;
  elementBounds?: UIElementBounds;
  isPasswordTarget?: boolean;
  text?: string;
  scrollDelta?: number;
  reason: string;
  preview: string;
}

export interface ScreenGuidanceResult {
  captureId: string;
  summary: string;
  steps: string[];
  warnings: string[];
  proposedAction?: ProposedComputerAction;
}

export interface ComputerActionResult {
  actionId: string;
  ok: boolean;
  verified: boolean;
  message: string;
  postActionCapture?: CapturedScreenContext;
}

export interface ComputerUseAPI {
  listSources: () => Promise<CaptureSourceInfo[]>;
  getSessionState: () => Promise<ObservationSessionState>;
  onSessionChanged: (callback: (session: ObservationSessionState) => void) => () => void;
  captureOnce: (sourceId: string, includeAccessibility: boolean) => Promise<CapturedScreenContext>;
  startSession: (params: {
    sourceId: string;
    sourceName: string;
    mode: 'window_session' | 'screen_session';
    durationMinutes: number;
    includeAccessibility: boolean;
  }) => Promise<ObservationSessionState>;
  pauseSession: () => Promise<ObservationSessionState>;
  resumeSession: () => Promise<ObservationSessionState>;
  stopSession: () => Promise<ObservationSessionState>;
  captureSessionFrame: () => Promise<CapturedScreenContext>;
  analyzeScreen: (params: {
    captureId: string;
    question: string;
    providerId?: string;
    model?: string;
  }) => Promise<ScreenGuidanceResult>;
  executeApprovedAction: (action: ProposedComputerAction) => Promise<ComputerActionResult>;
}

// ══════════════════════════════════════════════════
// ── Voice & Audio System Types ──
// ══════════════════════════════════════════════════

export interface VoiceSettings {
  sttProviderId: string;
  ttsProviderId: string;
  voiceId: string;
  speed: number;
  volume: number;
  autoSpeak: boolean;
  pushToTalk: boolean;
  bargeIn: boolean;
  noiseSuppression: boolean;
  inputDeviceId: string;
  outputDeviceId: string;
}

export interface STTProviderInfo {
  id: string;
  name: string;
  isCloud: boolean;
  isAvailable: boolean;
  requiresKey: boolean;
  description: string;
}

export interface TTSProviderInfo {
  id: string;
  name: string;
  isCloud: boolean;
  isAvailable: boolean;
  description: string;
}

export interface VoiceProfileInfo {
  id: string;
  name: string;
  locale: string;
  gender?: string;
  providerId: string;
}

export interface LipSyncFrame {
  timeMs: number;
  amplitude: number;
  viseme?: string;
}

export interface VoiceTranscriptionRequest {
  audioBase64: string;
  mimeType: string;
  languageHint?: 'ar' | 'en' | 'auto';
  providerId?: string;
}

export interface VoiceTranscriptionResult {
  text: string;
  providerId: string;
  isCloud: boolean;
}

export interface VoiceSynthesisRequest {
  text: string;
  language?: 'ar' | 'en';
  voiceId?: string;
  speed?: number;
  providerId?: string;
}

export interface VoiceSynthesisResult {
  providerId: string;
  mimeType: string;
  audioBase64?: string;
  useBrowserSpeechFallback?: boolean;
  frames: LipSyncFrame[];
}

export interface VoiceAPI {
  getSettings: () => Promise<VoiceSettings>;
  updateSettings: (patch: Partial<VoiceSettings>) => Promise<VoiceSettings>;
  onSettingsChanged: (callback: (settings: VoiceSettings) => void) => () => void;
  listProviders: () => Promise<{ stt: STTProviderInfo[]; tts: TTSProviderInfo[] }>;
  listVoices: () => Promise<VoiceProfileInfo[]>;
  transcribe: (req: VoiceTranscriptionRequest) => Promise<VoiceTranscriptionResult>;
  synthesize: (req: VoiceSynthesisRequest) => Promise<VoiceSynthesisResult>;
  sendLipSync: (amplitude: number) => void;
}

// ══════════════════════════════════════════════════
// ── Documents & Study Types ──
// ══════════════════════════════════════════════════

export interface PickedPdfFile {
  fileName: string;
  filePath: string;
  byteLength: number;
  dataBase64: string;
}

export interface DocsAPI {
  pickPdf: () => Promise<PickedPdfFile | null>;
}

export interface StudyBookmark {
  id: string;
  docKey: string;
  pageNumber: number;
  label: string;
  createdAt: number;
}

export interface StudyNote {
  id: string;
  docKey: string;
  pageNumber: number;
  quote?: string;
  note: string;
  createdAt: number;
}

export interface StudyQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  pageReference?: string;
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
  agent: AgentAPI;
  computer: ComputerUseAPI;
  voice: VoiceAPI;
  docs: DocsAPI;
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
  onLipSync: (callback: (amplitude: number) => void) => () => void;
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
  | 'playful'
  | 'serious'
  | 'sarcastic'
  | 'wise'
  | 'energetic';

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
