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

export type QualityTier = 'auto' | 'high' | 'balanced' | 'low';

export type PetSizePreset = 'xs' | 'small' | 'medium' | 'large';

export type CompanionStyle = 'voxel' | 'glass' | 'soft';

export type CompanionEmotion =
  | 'idle'
  | 'curious'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'concerned'
  | 'focused'
  | 'sleepy'
  | 'celebrating'
  | 'listening'
  | 'sad'
  | 'error';

export type PatrolRangePreset = 'anchored' | 'balanced' | 'wide';
export type PatrolSpeedPreset = 'slow' | 'normal' | 'lively';
export type PatrolMotionState =
  | 'resting'
  | 'preparing'
  | 'gliding'
  | 'arrived'
  | 'user-dragged'
  | 'paused';

export interface PetSettings {
  visible: boolean;
  mode: InteractionMode;
  muted: boolean;
  reducedMotion: boolean;
  activeCharacterId?: CharacterId;
  visualStyle?: CompanionStyle;
  qualityTier?: QualityTier;
  petSize?: PetSizePreset;
  autonomousMovement?: boolean;
  patrolRange?: PatrolRangePreset;
  patrolSpeed?: PatrolSpeedPreset;
  patrolRestMs?: number;
  bubbleDelayMs?: number;
  bubbleDurationMs?: number;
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
  previewPetMovement?: () => Promise<boolean>;
  onPetSettingsChanged: (callback: (settings: PetSettings) => void) => () => void;
  getPatrolState?: () => Promise<PatrolMotionState>;
  onPatrolStateChanged?: (callback: (state: PatrolMotionState) => void) => () => void;
  onQuickPrompt?: (callback: (text: string) => void) => () => void;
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
    route?: RoutingDecision;
  }) => void) => () => void;
  onError: (callback: (data: { requestId: string; error: string }) => void) => () => void;
  configureProvider: (providerId: string, apiKey: string) => Promise<boolean>;
  getProviders: () => Promise<ProviderInfo[]>;
  getModels: (providerId: string) => Promise<AIModelInfo[]>;
  getKeyStatus: (providerId: string) => Promise<boolean>;
  removeKey: (providerId: string) => Promise<void>;
  getRoutingPolicy: () => Promise<RoutingPolicy>;
  updateRoutingPolicy: (patch: Partial<RoutingPolicy>) => Promise<RoutingPolicy>;
  getUsage: () => Promise<UsageDailyLedger>;
  resetUsage: () => Promise<UsageDailyLedger>;
  previewRoute: (input: {
    taskType?: RoutingTaskType;
    prompt?: string;
    sensitivity?: DataSensitivity;
    requireVision?: boolean;
    requireTools?: boolean;
    requireWeb?: boolean;
  }) => Promise<RoutingDecision>;
  webSearch: (
    query: string,
    maxResults?: number
  ) => Promise<{
    query: string;
    fetchedAt: string;
    count: number;
    results: Array<{ title: string; url: string; snippet: string }>;
  }>;
  getOllamaStatus: () => Promise<OllamaStatus>;
  setOllamaEndpoint: (endpoint: string) => Promise<OllamaStatus>;
  refreshOllamaModels: () => Promise<OllamaStatus>;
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
  replansUsed?: number;
  pendingApproval?: AgentApprovalRequest;
  summaryReport?: string;
  error?: string;
  providerId?: string;
  model?: string;
  skillId?: string;
}

export interface CommandPolicyStatus {
  enabled: boolean;
  allowedExecutables: string[];
  maxTimeoutMs: number;
  maxOutputBytes: number;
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
  startTask: (
    goal: string,
    options?: { model?: string; providerId?: string; maxSteps?: number; skillId?: string }
  ) => Promise<AgentTask>;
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
  getCommandPolicy: () => Promise<CommandPolicyStatus>;
  setCommandPolicy: (enabled: boolean) => Promise<CommandPolicyStatus>;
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
  intervalSeconds?: number;
  capturesCount?: number;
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
  uiaAvailable?: boolean;
  sessionMode?: ObservationMode;
  expiresAt?: number;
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

export interface SemanticVerificationResult {
  verified: boolean;
  confidence: 'high' | 'medium' | 'unverified';
  reason: string;
  checks: {
    postCapturePresent: boolean;
    windowFocusMatched: boolean | null;
    uiaTreeDeltaDetected: boolean | null;
    targetElementStateChanged: boolean | null;
  };
}

export interface ComputerActionResult {
  actionId: string;
  ok: boolean;
  verified: boolean;
  message: string;
  postActionCapture?: CapturedScreenContext;
  verification?: SemanticVerificationResult;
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
    intervalSeconds?: number;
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
  clearCapture: (captureId?: string) => Promise<void>;
}

// ══════════════════════════════════════════════════
// ── Voice & Audio System Types ──
// ══════════════════════════════════════════════════

export interface CharacterVoiceOverride {
  providerPreference?: string;
  voiceIdAr?: string;
  voiceIdEn?: string;
  rateMultiplier?: number;
  pitch?: number;
}

export type SpeechSyncStrategy =
  | 'viseme'
  | 'rms-envelope-approx'
  | 'speech-boundary-approx';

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
  cloudTtsOptIn?: boolean;
  characterVoices?: Partial<Record<CharacterId, CharacterVoiceOverride>>;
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
  requiresKey?: boolean;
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
  pitch?: number;
  characterId?: CharacterId;
  providerId?: string;
}

export interface VoiceSynthesisResult {
  providerId: string;
  mimeType: string;
  audioBase64?: string;
  useBrowserSpeechFallback?: boolean;
  frames: LipSyncFrame[];
  syncStrategy?: SpeechSyncStrategy;
  resolvedVoiceId?: string;
  effectiveSpeed?: number;
  effectivePitch?: number;
  voiceLocaleMissing?: 'ar' | 'en';
  diagnosticReason?: string;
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

export type ParsedAttachmentKind = 'pdf' | 'image' | 'text' | 'docx' | 'pptx' | 'xlsx' | 'unsupported';

export type AttachmentFailureStage = 'validation' | 'ipc' | 'parser' | 'pdf-index' | 'persistence';

export interface ParsedAttachmentResult {
  id: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  kind: ParsedAttachmentKind;
  status: 'ready' | 'unsupported' | 'error';
  failureStage?: AttachmentFailureStage;
  extractedText?: string;
  truncated?: boolean;
  dataBase64?: string;
  itemCount?: number;
  warning?: string;
  error?: string;
}

export interface DocsAPI {
  pickPdf: () => Promise<PickedPdfFile | null>;
  pickFiles: (locale?: 'ar' | 'en') => Promise<ParsedAttachmentResult[]>;
  parseBuffer: (input: {
    fileName: string;
    mimeType?: string;
    dataBase64: string;
    locale?: 'ar' | 'en';
  }) => Promise<ParsedAttachmentResult>;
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
// ── Memory, Skills & Knowledge Base Types ──
// ══════════════════════════════════════════════════

export type MemoryCategory = 'preferences' | 'project' | 'episodic';
export type MemorySyncScope = 'local' | 'cloud_eligible';

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  source: string;
  conversationId?: string;
  folderPath?: string;
  syncScope: MemorySyncScope;
  createdAt: number;
  updatedAt: number;
}

export interface MemorySettings {
  captureEnabled: boolean;
  retrievalEnabled: boolean;
  defaultProjectScope: MemorySyncScope;
  excludedConversationIds: string[];
  excludedFolders: string[];
}

export interface MemoryAPI {
  list: (category?: MemoryCategory) => Promise<MemoryEntry[]>;
  create: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    source?: string;
    conversationId?: string;
    folderPath?: string;
    syncScope?: MemorySyncScope;
  }) => Promise<MemoryEntry>;
  update: (id: string, patch: { title?: string; content?: string; syncScope?: MemorySyncScope }) => Promise<MemoryEntry>;
  remove: (id: string) => Promise<void>;
  clearCategory: (category: MemoryCategory) => Promise<void>;
  getSettings: () => Promise<MemorySettings>;
  updateSettings: (patch: Partial<MemorySettings>) => Promise<MemorySettings>;
  searchRelevant: (query: string, limit?: number) => Promise<MemoryEntry[]>;
}

export type SkillSource = 'builtin' | 'local' | 'third_party';

export interface SkillManifest {
  id: string;
  version: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  instructions: string;
  supportedTaskTypes: string[];
  requiredTools: string[];
  requiredScopes: string[];
  inputSchema: string;
  outputSchema: string;
  source: SkillSource;
  integrityHash: string;
  minAppVersion: string;
  platform: 'windows' | 'all';
  validationStatus: 'verified' | 'unverified';
  enabled: boolean;
  approvedByUser: boolean;
  installedAt: number;
}

export interface SkillInstallInput {
  id: string;
  version: string;
  name: string;
  nameAr?: string;
  description: string;
  descriptionAr?: string;
  instructions: string;
  supportedTaskTypes?: string[];
  requiredTools: string[];
  requiredScopes?: string[];
  inputSchema?: string;
  outputSchema?: string;
  source?: 'local' | 'third_party';
  expectedHash?: string;
}

export interface SkillsAPI {
  list: () => Promise<SkillManifest[]>;
  toggle: (skillId: string, enabled: boolean) => Promise<SkillManifest[]>;
  install: (manifest: SkillInstallInput, userApproved: boolean) => Promise<SkillManifest>;
  uninstall: (skillId: string) => Promise<SkillManifest[]>;
}

export interface KnowledgeSource {
  id: string;
  path: string;
  name: string;
  fileCount: number;
  chunkCount: number;
  lastIndexedAt: number;
  excludedPatterns: string[];
}

export interface KnowledgeSearchHit {
  sourceId: string;
  filePath: string;
  fileName: string;
  lineRange: string;
  snippet: string;
  score: number;
}

export interface KnowledgeAPI {
  listSources: () => Promise<KnowledgeSource[]>;
  pickAndAddSource: () => Promise<KnowledgeSource | null>;
  reindexSource: (sourceId: string) => Promise<KnowledgeSource>;
  removeSource: (sourceId: string) => Promise<KnowledgeSource[]>;
  search: (query: string, limit?: number) => Promise<KnowledgeSearchHit[]>;
}

// ══════════════════════════════════════════════════
// ── Cloud Sync, Account & Backup Types ──
// ══════════════════════════════════════════════════

export type SyncEntityType = 'conversation' | 'message' | 'memory';
export type ConflictResolutionStrategy = 'keep_local' | 'keep_remote' | 'preserve_both';

export interface SyncQueueItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: 'upsert' | 'delete';
  idempotencyKey: string;
  version: number;
  checksum: string;
  payload: Record<string, unknown>;
  enqueuedAt: number;
  attempts: number;
  lastError?: string;
}

export interface SyncRecordSnapshot {
  id: string;
  entityType: SyncEntityType;
  version: number;
  checksum: string;
  updatedAt: number;
  deletedAt?: number | null;
  payload: Record<string, unknown>;
}

export interface SyncConflict {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  reason: 'concurrent_edit' | 'delete_vs_edit';
  local: SyncRecordSnapshot;
  remote: SyncRecordSnapshot;
  detectedAt: number;
}

export interface SyncStatus {
  configured: boolean;
  supabaseUrl: string;
  enabled: boolean;
  signedIn: boolean;
  userId?: string;
  userEmail?: string;
  pendingCount: number;
  conflictCount: number;
  tombstoneCount: number;
  lastSyncedAt?: number;
  lastError?: string;
  safeStorageAvailable: boolean;
}

export interface SyncRunResult {
  pushed: number;
  pulled: number;
  conflicts: SyncConflict[];
  appliedRemote: SyncRecordSnapshot[];
  error?: string;
}

export interface ZackBackupBundle {
  schemaVersion: number;
  exportedAt: number;
  appVersion: string;
  containsSecrets: false;
  conversations: Conversation[];
  studyBookmarks: StudyBookmark[];
  studyNotes: StudyNote[];
  memories: MemoryEntry[];
  memorySettings: MemorySettings;
  petSettings: PetSettings;
  voiceSettings: VoiceSettings;
  routingPolicy: RoutingPolicy;
}

export interface SyncAPI {
  getStatus: () => Promise<SyncStatus>;
  configure: (input: { supabaseUrl: string; anonKey?: string; enabled: boolean }) => Promise<SyncStatus>;
  signIn: (email: string, password: string) => Promise<SyncStatus>;
  signUp: (email: string, password: string) => Promise<{ status: SyncStatus; message: string }>;
  signOut: () => Promise<SyncStatus>;
  enqueue: (item: {
    entityType: SyncEntityType;
    entityId: string;
    operation: 'upsert' | 'delete';
    payload: Record<string, unknown>;
  }) => Promise<SyncStatus>;
  syncNow: (localSnapshots?: SyncRecordSnapshot[]) => Promise<SyncRunResult>;
  listConflicts: () => Promise<SyncConflict[]>;
  resolveConflict: (
    conflictId: string,
    strategy: ConflictResolutionStrategy
  ) => Promise<{ conflicts: SyncConflict[]; resolvedRecord?: SyncRecordSnapshot }>;
  exportBackup: (clientData: {
    conversations: Conversation[];
    studyBookmarks: StudyBookmark[];
    studyNotes: StudyNote[];
  }) => Promise<{ savedPath: string | null }>;
  pickAndParseBackup: () => Promise<ZackBackupBundle | null>;
}

// ══════════════════════════════════════════════════
// ── Diagnostics, Crash Reports & Auto-Updater Types ──
// ══════════════════════════════════════════════════

export interface CrashReportSummary {
  id: string;
  timestamp: number;
  source: 'uncaughtException' | 'unhandledRejection' | 'rendererGone' | 'childGone';
  message: string;
  stack: string;
  memoryRssMb: number;
  uptimeSec: number;
}

export interface RuntimeProfileSnapshot {
  appVersion: string;
  isPackaged: boolean;
  electronVersion: string;
  nodeVersion: string;
  platform: string;
  startupMs: number;
  uptimeSec: number;
  memoryRssMb: number;
  heapUsedMb: number;
  cpuUserMs: number;
  cpuSystemMs: number;
  displays: Array<{ width: number; height: number; scaleFactor: number; isPrimary: boolean }>;
  crashReportingEnabled: boolean;
  crashReportCount: number;
  recentCrashReports: CrashReportSummary[];
}

export interface UpdaterStatus {
  currentVersion: string;
  isPackaged: boolean;
  state: 'idle' | 'dev_unpacked' | 'checking' | 'available' | 'up_to_date' | 'downloaded' | 'error';
  availableVersion?: string;
  lastCheckedAt?: number;
  message: string;
}

export interface DiagnosticsAPI {
  getProfile: () => Promise<RuntimeProfileSnapshot>;
  setCrashReportingEnabled: (enabled: boolean) => Promise<boolean>;
  clearCrashReports: () => Promise<void>;
  getUpdaterStatus: () => Promise<UpdaterStatus>;
  checkForUpdates: () => Promise<UpdaterStatus>;
  downloadUpdate: () => Promise<UpdaterStatus>;
  quitAndInstallUpdate: () => Promise<void>;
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
  memory: MemoryAPI;
  skills: SkillsAPI;
  knowledge: KnowledgeAPI;
  sync: SyncAPI;
  diagnostics: DiagnosticsAPI;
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
  getOverlayContext: () => Promise<{
    bounds: { x: number; y: number; width: number; height: number };
    workArea: { x: number; y: number; width: number; height: number };
  }>;
  notifyManualInteraction: () => void;
  focusMainWindow: () => void;
  setFocusable: (focusable: boolean) => void;
  sendQuickPrompt: (text: string) => void;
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

export interface MediaAttachmentInput {
  mimeType: string;
  dataBase64: string;
  name?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  characterId?: CharacterId;
  providerId?: string;
  modelId?: string;
  modelName?: string;
  mood?: string;
  timestamp: number;
  attachments?: FileAttachment[];
  toolCalls?: ToolCall[];
  knowledgeSources?: Array<{
    fileName: string;
    filePath: string;
    lineRange: string;
  }>;
}

export interface FileAttachment {
  id?: string;
  name: string;
  type: string;
  size: number;
  kind?: ParsedAttachmentKind;
  status?: 'ready' | 'unsupported' | 'error';
  itemCount?: number;
  truncated?: boolean;
  error?: string;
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

export type RoutingTaskType =
  | 'chat'
  | 'reasoning'
  | 'coding'
  | 'document_analysis'
  | 'vision'
  | 'web_research'
  | 'transcription'
  | 'tool_planning';

export type DataSensitivity = 'standard' | 'sensitive';
export type RoutingMode = 'auto' | 'manual';

export interface RoutingModelPreference {
  providerId: string;
  modelId: string;
}

export interface RoutingPolicy {
  mode: RoutingMode;
  manualProviderId?: string;
  manualModelId?: string;
  preferredProviderOrder: string[];
  allowFallback: boolean;
  localOnly: boolean;
  routeSensitiveToLocalOnly: boolean;
  allowCloudFallbackOnSensitive: boolean;
  perTaskPreferences: Partial<Record<RoutingTaskType, RoutingModelPreference>>;
  maxEstimatedCostUsdPerDay: number;
  maxTokensPerDay: number;
}

export interface RoutingDecision {
  providerId: string;
  modelId: string;
  modelName?: string;
  isLocal: boolean;
  mode: RoutingMode;
  taskType: RoutingTaskType;
  sensitivity: DataSensitivity;
  reason: string;
  usedFallback: boolean;
  fallbackFrom?: string;
  estimatedCostUsd: number;
  blockedReason?: string;
}

export interface ProviderUsageBucket {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface UsageDailyLedger {
  date: string;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  requestCount: number;
  byProvider: Record<string, ProviderUsageBucket>;
}

export interface OllamaStatus {
  endpoint: string;
  available: boolean;
  models: AIModelInfo[];
  totalMemoryGb: number;
  freeMemoryGb: number;
  hardwareCaveat: string;
  error?: string;
}

export interface ChatRequestOptions {
  model?: string;
  providerId?: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  taskType?: RoutingTaskType;
  routingMode?: RoutingMode;
  sensitivity?: DataSensitivity;
  requireTools?: boolean;
  requireVision?: boolean;
  requireWeb?: boolean;
  isOffline?: boolean;
  images?: MediaAttachmentInput[];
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
  isLocal?: boolean;
  requiresApiKey?: boolean;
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
  reasoningTier?: 'standard' | 'high';
  latencyTier?: 'fast' | 'medium' | 'slow';
  costTier?: 'free_local' | 'economy' | 'balanced' | 'premium';
  estimatedCostPer1MTokensUsd?: number;
  isLocal?: boolean;
}
