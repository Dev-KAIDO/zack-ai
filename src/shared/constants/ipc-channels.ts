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

  // ── Pet Window ──
  PET_SET_IGNORE_MOUSE: 'pet:setIgnoreMouseEvents',
  PET_SET_POSITION: 'pet:setPosition',
  PET_GET_POSITION: 'pet:getPosition',
  PET_GET_SCREEN_SIZE: 'pet:getScreenSize',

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

  // ── App Info ──
  APP_GET_VERSION: 'app:getVersion',
  APP_GET_NAME: 'app:getName',
} as const;

export type IPCChannel = (typeof IPC)[keyof typeof IPC];
