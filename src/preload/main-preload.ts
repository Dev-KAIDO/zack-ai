/**
 * Preload script for the Main Chat Window.
 *
 * Exposes a minimal, typed API via contextBridge — no Node.js primitives
 * or AI secrets are exposed to the renderer.
 */

import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants/ipc-channels';
import type {
  AgentAPI,
  AgentTask,
  AIAPI,
  AppAPI,
  ChatBridgeAPI,
  ChatMessage,
  ChatRequestOptions,
  ComputerUseAPI,
  DiagnosticsAPI,
  DocsAPI,
  ElectronAPI,
  KnowledgeAPI,
  MemoryAPI,
  ObservationSessionState,
  PatrolMotionState,
  PetSettings,
  RoutingDecision,
  SkillsAPI,
  SyncAPI,
  TokenUsage,
  VoiceAPI,
  VoiceSettings,
  WindowAPI,
} from '../shared/types';

const windowAPI: WindowAPI = {
  minimize: () => ipcRenderer.send(IPC.WINDOW_MINIMIZE),
  maximize: () => ipcRenderer.send(IPC.WINDOW_MAXIMIZE),
  close: () => ipcRenderer.send(IPC.WINDOW_CLOSE),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke(IPC.WINDOW_IS_MAXIMIZED),
  onMaximizeChange: (callback: (isMaximized: boolean) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, value: boolean) => callback(value);
    ipcRenderer.on(IPC.WINDOW_MAXIMIZE_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.WINDOW_MAXIMIZE_CHANGED, handler);
  },
};

const chatAPI: ChatBridgeAPI = {
  updateMood: (mood: string) => ipcRenderer.send(IPC.CHAT_MOOD_UPDATE, mood),
  updateState: (state: string) => ipcRenderer.send(IPC.CHAT_STATE_UPDATE, state),
  showBubble: (text: string) => ipcRenderer.send(IPC.PET_BUBBLE_TEXT, text),
  getPetSettings: (): Promise<PetSettings> => ipcRenderer.invoke(IPC.PET_GET_SETTINGS),
  updatePetSettings: (patch: Partial<PetSettings>): Promise<PetSettings> =>
    ipcRenderer.invoke(IPC.PET_UPDATE_SETTINGS, patch),
  resetPetPosition: (): Promise<[number, number]> => ipcRenderer.invoke(IPC.PET_RESET_POSITION),
  previewPetMovement: (): Promise<boolean> => ipcRenderer.invoke(IPC.PET_PREVIEW_MOVEMENT),
  onPetSettingsChanged: (callback: (settings: PetSettings) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: PetSettings) => callback(settings);
    ipcRenderer.on(IPC.PET_SETTINGS_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.PET_SETTINGS_CHANGED, handler);
  },
  getPatrolState: (): Promise<PatrolMotionState> => ipcRenderer.invoke(IPC.PET_GET_PATROL_STATUS),
  onPatrolStateChanged: (callback: (state: PatrolMotionState) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: PatrolMotionState) => callback(state);
    ipcRenderer.on(IPC.PET_PATROL_STATE_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.PET_PATROL_STATE_CHANGED, handler);
  },
  onQuickPrompt: (callback: (text: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, text: string) => callback(text);
    ipcRenderer.on(IPC.PET_QUICK_PROMPT_RECEIVED, handler);
    return () => ipcRenderer.removeListener(IPC.PET_QUICK_PROMPT_RECEIVED, handler);
  },
};

const aiAPI: AIAPI = {
  sendMessage: (requestId: string, messages: ChatMessage[], options?: ChatRequestOptions) => {
    ipcRenderer.send(IPC.AI_CHAT, { requestId, messages, options });
  },
  cancelMessage: (requestId: string) => {
    ipcRenderer.send(IPC.AI_CHAT_CANCEL, requestId);
  },
  onChunk: (callback: (data: { requestId: string; chunk: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: { requestId: string; chunk: string }) =>
      callback(data);
    ipcRenderer.on(IPC.AI_CHAT_CHUNK, handler);
    return () => ipcRenderer.removeListener(IPC.AI_CHAT_CHUNK, handler);
  },
  onComplete: (
    callback: (data: {
      requestId: string;
      fullText: string;
      usage?: TokenUsage;
      route?: RoutingDecision;
    }) => void
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      data: {
        requestId: string;
        fullText: string;
        usage?: TokenUsage;
        route?: RoutingDecision;
      }
    ) => callback(data);
    ipcRenderer.on(IPC.AI_CHAT_DONE, handler);
    return () => ipcRenderer.removeListener(IPC.AI_CHAT_DONE, handler);
  },
  onError: (callback: (data: { requestId: string; error: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: { requestId: string; error: string }) =>
      callback(data);
    ipcRenderer.on(IPC.AI_CHAT_ERROR, handler);
    return () => ipcRenderer.removeListener(IPC.AI_CHAT_ERROR, handler);
  },
  configureProvider: (providerId: string, apiKey: string): Promise<boolean> => {
    return ipcRenderer.invoke(IPC.AI_CONFIGURE, providerId, apiKey);
  },
  getProviders: () => {
    return ipcRenderer.invoke(IPC.AI_GET_PROVIDERS);
  },
  getModels: (providerId: string) => {
    return ipcRenderer.invoke(IPC.AI_GET_MODELS, providerId);
  },
  getKeyStatus: (providerId: string): Promise<boolean> => {
    return ipcRenderer.invoke(IPC.AI_GET_KEY_STATUS, providerId);
  },
  removeKey: (providerId: string): Promise<void> => {
    return ipcRenderer.invoke(IPC.AI_REMOVE_KEY, providerId);
  },
  getRoutingPolicy: () => ipcRenderer.invoke(IPC.AI_GET_ROUTING_POLICY),
  updateRoutingPolicy: (patch) => ipcRenderer.invoke(IPC.AI_UPDATE_ROUTING_POLICY, patch),
  getUsage: () => ipcRenderer.invoke(IPC.AI_GET_USAGE),
  resetUsage: () => ipcRenderer.invoke(IPC.AI_RESET_USAGE),
  previewRoute: (input) => ipcRenderer.invoke(IPC.AI_PREVIEW_ROUTE, input),
  webSearch: (query, maxResults) => ipcRenderer.invoke(IPC.AI_WEB_SEARCH, query, maxResults),
  getOllamaStatus: () => ipcRenderer.invoke(IPC.OLLAMA_GET_STATUS),
  setOllamaEndpoint: (endpoint) => ipcRenderer.invoke(IPC.OLLAMA_SET_ENDPOINT, endpoint),
  refreshOllamaModels: () => ipcRenderer.invoke(IPC.OLLAMA_REFRESH_MODELS),
};

const agentAPI: AgentAPI = {
  startTask: (goal, options) => ipcRenderer.invoke(IPC.AGENT_START_TASK, goal, options),
  cancelTask: (taskId) => ipcRenderer.invoke(IPC.AGENT_CANCEL_TASK, taskId),
  respondApproval: (taskId, approvalId, approved) =>
    ipcRenderer.invoke(IPC.AGENT_RESPOND_APPROVAL, taskId, approvalId, approved),
  getTasks: () => ipcRenderer.invoke(IPC.AGENT_GET_TASKS),
  onTaskUpdated: (callback: (task: AgentTask) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, task: AgentTask) => callback(task);
    ipcRenderer.on(IPC.AGENT_TASK_UPDATED, handler);
    return () => ipcRenderer.removeListener(IPC.AGENT_TASK_UPDATED, handler);
  },
  getApprovedRoots: () => ipcRenderer.invoke(IPC.AGENT_GET_ROOTS),
  pickAndAddApprovedRoot: () => ipcRenderer.invoke(IPC.AGENT_PICK_AND_ADD_ROOT),
  removeApprovedRoot: (rootId) => ipcRenderer.invoke(IPC.AGENT_REMOVE_ROOT, rootId),
  getRollbacks: () => ipcRenderer.invoke(IPC.AGENT_GET_ROLLBACKS),
  undoRollback: (rollbackId) => ipcRenderer.invoke(IPC.AGENT_UNDO_ROLLBACK, rollbackId),
  getAuditLog: () => ipcRenderer.invoke(IPC.AGENT_GET_AUDIT_LOG),
  getCommandPolicy: () => ipcRenderer.invoke(IPC.AGENT_GET_COMMAND_POLICY),
  setCommandPolicy: (enabled) => ipcRenderer.invoke(IPC.AGENT_SET_COMMAND_POLICY, enabled),
};

const computerAPI: ComputerUseAPI = {
  listSources: () => ipcRenderer.invoke(IPC.COMPUTER_LIST_SOURCES),
  getSessionState: () => ipcRenderer.invoke(IPC.COMPUTER_GET_SESSION),
  onSessionChanged: (callback: (session: ObservationSessionState) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, session: ObservationSessionState) =>
      callback(session);
    ipcRenderer.on(IPC.COMPUTER_SESSION_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.COMPUTER_SESSION_CHANGED, handler);
  },
  captureOnce: (sourceId, includeAccessibility) =>
    ipcRenderer.invoke(IPC.COMPUTER_CAPTURE_ONCE, sourceId, includeAccessibility),
  startSession: (params) => ipcRenderer.invoke(IPC.COMPUTER_START_SESSION, params),
  pauseSession: () => ipcRenderer.invoke(IPC.COMPUTER_PAUSE_SESSION),
  resumeSession: () => ipcRenderer.invoke(IPC.COMPUTER_RESUME_SESSION),
  stopSession: () => ipcRenderer.invoke(IPC.COMPUTER_STOP_SESSION),
  captureSessionFrame: () => ipcRenderer.invoke(IPC.COMPUTER_CAPTURE_SESSION_FRAME),
  analyzeScreen: (params) => ipcRenderer.invoke(IPC.COMPUTER_ANALYZE_SCREEN, params),
  executeApprovedAction: (action) => ipcRenderer.invoke(IPC.COMPUTER_EXECUTE_ACTION, action),
  clearCapture: (captureId) => ipcRenderer.invoke(IPC.COMPUTER_CLEAR_CAPTURE, captureId),
};

const voiceAPI: VoiceAPI = {
  getSettings: () => ipcRenderer.invoke(IPC.VOICE_GET_SETTINGS),
  updateSettings: (patch: Partial<VoiceSettings>) =>
    ipcRenderer.invoke(IPC.VOICE_UPDATE_SETTINGS, patch),
  onSettingsChanged: (callback: (settings: VoiceSettings) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: VoiceSettings) =>
      callback(settings);
    ipcRenderer.on(IPC.VOICE_SETTINGS_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.VOICE_SETTINGS_CHANGED, handler);
  },
  listProviders: () => ipcRenderer.invoke(IPC.VOICE_LIST_PROVIDERS),
  listVoices: () => ipcRenderer.invoke(IPC.VOICE_LIST_VOICES),
  transcribe: (req) => ipcRenderer.invoke(IPC.VOICE_TRANSCRIBE, req),
  synthesize: (req) => ipcRenderer.invoke(IPC.VOICE_SYNTHESIZE, req),
  sendLipSync: (amplitude: number) => ipcRenderer.send(IPC.VOICE_LIP_SYNC, amplitude),
};

const docsAPI: DocsAPI = {
  pickPdf: () => ipcRenderer.invoke(IPC.DOCS_PICK_PDF),
  pickFiles: (locale) => ipcRenderer.invoke(IPC.DOCS_PICK_FILES, locale),
  parseBuffer: (input) => ipcRenderer.invoke(IPC.DOCS_PARSE_FILE, input),
};

const memoryAPI: MemoryAPI = {
  list: (category) => ipcRenderer.invoke(IPC.MEMORY_LIST, category),
  create: (input) => ipcRenderer.invoke(IPC.MEMORY_CREATE, input),
  update: (id, patch) => ipcRenderer.invoke(IPC.MEMORY_UPDATE, id, patch),
  remove: (id) => ipcRenderer.invoke(IPC.MEMORY_DELETE, id),
  clearCategory: (category) => ipcRenderer.invoke(IPC.MEMORY_CLEAR_CATEGORY, category),
  getSettings: () => ipcRenderer.invoke(IPC.MEMORY_GET_SETTINGS),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.MEMORY_UPDATE_SETTINGS, patch),
  searchRelevant: (query, limit) => ipcRenderer.invoke(IPC.MEMORY_SEARCH_RELEVANT, query, limit),
};

const skillsAPI: SkillsAPI = {
  list: () => ipcRenderer.invoke(IPC.SKILLS_LIST),
  toggle: (skillId, enabled) => ipcRenderer.invoke(IPC.SKILLS_TOGGLE, skillId, enabled),
  install: (manifest, userApproved) =>
    ipcRenderer.invoke(IPC.SKILLS_INSTALL, manifest, userApproved),
  uninstall: (skillId) => ipcRenderer.invoke(IPC.SKILLS_UNINSTALL, skillId),
};

const knowledgeAPI: KnowledgeAPI = {
  listSources: () => ipcRenderer.invoke(IPC.KNOWLEDGE_LIST_SOURCES),
  pickAndAddSource: () => ipcRenderer.invoke(IPC.KNOWLEDGE_PICK_AND_ADD_SOURCE),
  reindexSource: (sourceId) => ipcRenderer.invoke(IPC.KNOWLEDGE_REINDEX_SOURCE, sourceId),
  removeSource: (sourceId) => ipcRenderer.invoke(IPC.KNOWLEDGE_REMOVE_SOURCE, sourceId),
  search: (query, limit) => ipcRenderer.invoke(IPC.KNOWLEDGE_SEARCH, query, limit),
};

const syncAPI: SyncAPI = {
  getStatus: () => ipcRenderer.invoke(IPC.SYNC_GET_STATUS),
  configure: (input) => ipcRenderer.invoke(IPC.SYNC_CONFIGURE, input),
  signIn: (email, password) => ipcRenderer.invoke(IPC.SYNC_SIGN_IN, email, password),
  signUp: (email, password) => ipcRenderer.invoke(IPC.SYNC_SIGN_UP, email, password),
  signOut: () => ipcRenderer.invoke(IPC.SYNC_SIGN_OUT),
  enqueue: (item) => ipcRenderer.invoke(IPC.SYNC_ENQUEUE, item),
  syncNow: (localSnapshots) => ipcRenderer.invoke(IPC.SYNC_RUN_NOW, localSnapshots),
  listConflicts: () => ipcRenderer.invoke(IPC.SYNC_LIST_CONFLICTS),
  resolveConflict: (conflictId, strategy) =>
    ipcRenderer.invoke(IPC.SYNC_RESOLVE_CONFLICT, conflictId, strategy),
  exportBackup: (clientData) => ipcRenderer.invoke(IPC.SYNC_EXPORT_BACKUP, clientData),
  pickAndParseBackup: () => ipcRenderer.invoke(IPC.SYNC_IMPORT_BACKUP),
};

const diagnosticsAPI: DiagnosticsAPI = {
  getProfile: () => ipcRenderer.invoke(IPC.DIAGNOSTICS_GET_PROFILE),
  setCrashReportingEnabled: (enabled) =>
    ipcRenderer.invoke(IPC.DIAGNOSTICS_SET_CRASH_ENABLED, enabled),
  clearCrashReports: () => ipcRenderer.invoke(IPC.DIAGNOSTICS_CLEAR_CRASHES),
  getUpdaterStatus: () => ipcRenderer.invoke(IPC.UPDATER_GET_STATUS),
  checkForUpdates: () => ipcRenderer.invoke(IPC.UPDATER_CHECK),
  downloadUpdate: () => ipcRenderer.invoke(IPC.UPDATER_DOWNLOAD),
  quitAndInstallUpdate: () => ipcRenderer.invoke(IPC.UPDATER_INSTALL),
};

const appAPI: AppAPI = {
  getVersion: (): Promise<string> => ipcRenderer.invoke(IPC.APP_GET_VERSION),
  getName: (): Promise<string> => ipcRenderer.invoke(IPC.APP_GET_NAME),
};

const electronAPI: ElectronAPI = {
  window: windowAPI,
  chat: chatAPI,
  ai: aiAPI,
  agent: agentAPI,
  computer: computerAPI,
  voice: voiceAPI,
  docs: docsAPI,
  memory: memoryAPI,
  skills: skillsAPI,
  knowledge: knowledgeAPI,
  sync: syncAPI,
  diagnostics: diagnosticsAPI,
  app: appAPI,
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
export type { ElectronAPI };
