/**
 * IPC Channel Constants
 *
 * Single source of truth for all Electron IPC channel names.
 * Used by Main Process, Preload scripts, and Renderer.
 */

export const IPC = {
  // ── Window Controls ──
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',
  WINDOW_MAXIMIZE_CHANGED: 'window:maximizeChanged',

  // ── Pet Window & Companion Controls ──
  PET_SET_IGNORE_MOUSE: 'pet:setIgnoreMouseEvents',
  PET_SET_POSITION: 'pet:setPosition',
  PET_GET_POSITION: 'pet:getPosition',
  PET_GET_SCREEN_SIZE: 'pet:getScreenSize',
  PET_GET_OVERLAY_CONTEXT: 'pet:getOverlayContext',
  PET_MANUAL_INTERACTION: 'pet:manualInteraction',
  PET_RESET_POSITION: 'pet:resetPosition',
  PET_PREVIEW_MOVEMENT: 'pet:previewMovement',
  PET_GET_SETTINGS: 'pet:getSettings',
  PET_UPDATE_SETTINGS: 'pet:updateSettings',
  PET_SETTINGS_CHANGED: 'pet:settingsChanged',
  PET_GET_PATROL_STATUS: 'pet:getPatrolStatus',
  PET_PATROL_STATE_CHANGED: 'pet:patrolStateChanged',
  PET_FOCUS_MAIN: 'pet:focusMain',
  PET_SET_FOCUSABLE: 'pet:setFocusable',
  PET_QUICK_PROMPT: 'pet:quickPrompt',
  PET_QUICK_PROMPT_RECEIVED: 'pet:quickPromptReceived',

  // ── Chat ↔ Pet Communication ──
  CHAT_MOOD_UPDATE: 'chat:moodUpdate',
  CHAT_STATE_UPDATE: 'chat:stateUpdate',
  PET_BUBBLE_TEXT: 'pet:bubbleText',
  MOOD_CHANGED: 'mood:changed',
  STATE_CHANGED: 'state:changed',
  BUBBLE_SHOW: 'bubble:show',

  // ── AI Provider ──
  AI_CHAT: 'ai:chat',
  AI_CHAT_CANCEL: 'ai:chat:cancel',
  AI_CHAT_CHUNK: 'ai:chat:chunk',
  AI_CHAT_DONE: 'ai:chat:done',
  AI_CHAT_ERROR: 'ai:chat:error',
  AI_CONFIGURE: 'ai:configure',
  AI_GET_PROVIDERS: 'ai:getProviders',
  AI_GET_MODELS: 'ai:getModels',
  AI_GET_KEY_STATUS: 'ai:getKeyStatus',
  AI_REMOVE_KEY: 'ai:removeKey',
  AI_GET_ROUTING_POLICY: 'ai:getRoutingPolicy',
  AI_UPDATE_ROUTING_POLICY: 'ai:updateRoutingPolicy',
  AI_GET_USAGE: 'ai:getUsage',
  AI_RESET_USAGE: 'ai:resetUsage',
  AI_PREVIEW_ROUTE: 'ai:previewRoute',
  AI_WEB_SEARCH: 'ai:webSearch',
  OLLAMA_GET_STATUS: 'ollama:getStatus',
  OLLAMA_SET_ENDPOINT: 'ollama:setEndpoint',
  OLLAMA_REFRESH_MODELS: 'ollama:refreshModels',

  // ── Agent Runtime, Permissions & Rollback ──
  AGENT_START_TASK: 'agent:startTask',
  AGENT_CANCEL_TASK: 'agent:cancelTask',
  AGENT_RESPOND_APPROVAL: 'agent:respondApproval',
  AGENT_GET_TASKS: 'agent:getTasks',
  AGENT_TASK_UPDATED: 'agent:taskUpdated',
  AGENT_GET_ROOTS: 'agent:getRoots',
  AGENT_PICK_AND_ADD_ROOT: 'agent:pickAndAddRoot',
  AGENT_REMOVE_ROOT: 'agent:removeRoot',
  AGENT_GET_ROLLBACKS: 'agent:getRollbacks',
  AGENT_UNDO_ROLLBACK: 'agent:undoRollback',
  AGENT_GET_AUDIT_LOG: 'agent:getAuditLog',
  AGENT_GET_COMMAND_POLICY: 'agent:getCommandPolicy',
  AGENT_SET_COMMAND_POLICY: 'agent:setCommandPolicy',

  // ── Computer Assistance & Screen Understanding ──
  COMPUTER_LIST_SOURCES: 'computer:listSources',
  COMPUTER_GET_SESSION: 'computer:getSession',
  COMPUTER_SESSION_CHANGED: 'computer:sessionChanged',
  COMPUTER_CAPTURE_ONCE: 'computer:captureOnce',
  COMPUTER_START_SESSION: 'computer:startSession',
  COMPUTER_PAUSE_SESSION: 'computer:pauseSession',
  COMPUTER_RESUME_SESSION: 'computer:resumeSession',
  COMPUTER_STOP_SESSION: 'computer:stopSession',
  COMPUTER_CAPTURE_SESSION_FRAME: 'computer:captureSessionFrame',
  COMPUTER_ANALYZE_SCREEN: 'computer:analyzeScreen',
  COMPUTER_EXECUTE_ACTION: 'computer:executeAction',
  COMPUTER_CLEAR_CAPTURE: 'computer:clearCapture',

  // ── Voice & Audio System ──
  VOICE_GET_SETTINGS: 'voice:getSettings',
  VOICE_UPDATE_SETTINGS: 'voice:updateSettings',
  VOICE_SETTINGS_CHANGED: 'voice:settingsChanged',
  VOICE_LIST_PROVIDERS: 'voice:listProviders',
  VOICE_LIST_VOICES: 'voice:listVoices',
  VOICE_TRANSCRIBE: 'voice:transcribe',
  VOICE_SYNTHESIZE: 'voice:synthesize',
  VOICE_LIP_SYNC: 'voice:lipSync',
  LIP_SYNC_CHANGED: 'pet:lipSyncChanged',

  // ── Documents & Study PDF ──
  DOCS_PICK_PDF: 'docs:pickPdf',
  DOCS_PICK_FILES: 'docs:pickFiles',
  DOCS_PARSE_FILE: 'docs:parseFile',

  // ── Memory System ──
  MEMORY_LIST: 'memory:list',
  MEMORY_CREATE: 'memory:create',
  MEMORY_UPDATE: 'memory:update',
  MEMORY_DELETE: 'memory:delete',
  MEMORY_CLEAR_CATEGORY: 'memory:clearCategory',
  MEMORY_GET_SETTINGS: 'memory:getSettings',
  MEMORY_UPDATE_SETTINGS: 'memory:updateSettings',
  MEMORY_SEARCH_RELEVANT: 'memory:searchRelevant',

  // ── Skills Architecture ──
  SKILLS_LIST: 'skills:list',
  SKILLS_TOGGLE: 'skills:toggle',
  SKILLS_INSTALL: 'skills:install',
  SKILLS_UNINSTALL: 'skills:uninstall',

  // ── Local Knowledge Base (separate from Memory) ──
  KNOWLEDGE_LIST_SOURCES: 'knowledge:listSources',
  KNOWLEDGE_PICK_AND_ADD_SOURCE: 'knowledge:pickAndAddSource',
  KNOWLEDGE_REINDEX_SOURCE: 'knowledge:reindexSource',
  KNOWLEDGE_REMOVE_SOURCE: 'knowledge:removeSource',
  KNOWLEDGE_SEARCH: 'knowledge:search',

  // ── Cloud Sync, Account & Backup/Privacy Center ──
  SYNC_GET_STATUS: 'sync:getStatus',
  SYNC_CONFIGURE: 'sync:configure',
  SYNC_SIGN_IN: 'sync:signIn',
  SYNC_SIGN_UP: 'sync:signUp',
  SYNC_SIGN_OUT: 'sync:signOut',
  SYNC_ENQUEUE: 'sync:enqueue',
  SYNC_RUN_NOW: 'sync:runNow',
  SYNC_LIST_CONFLICTS: 'sync:listConflicts',
  SYNC_RESOLVE_CONFLICT: 'sync:resolveConflict',
  SYNC_EXPORT_BACKUP: 'sync:exportBackup',
  SYNC_IMPORT_BACKUP: 'sync:importBackup',

  // ── Diagnostics, Crash Reporting & Updates ──
  DIAGNOSTICS_GET_PROFILE: 'diagnostics:getProfile',
  DIAGNOSTICS_SET_CRASH_ENABLED: 'diagnostics:setCrashEnabled',
  DIAGNOSTICS_CLEAR_CRASHES: 'diagnostics:clearCrashes',
  UPDATER_GET_STATUS: 'updater:getStatus',
  UPDATER_CHECK: 'updater:check',
  UPDATER_DOWNLOAD: 'updater:download',
  UPDATER_INSTALL: 'updater:install',

  // ── App Info ──
  APP_GET_VERSION: 'app:getVersion',
  APP_GET_NAME: 'app:getName',
} as const;

export type IPCChannel = (typeof IPC)[keyof typeof IPC];
