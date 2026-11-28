/**
 * Preload script for the Main Chat Window.
 *
 * Exposes a minimal, typed API via contextBridge — no Node.js primitives
 * or AI secrets are exposed to the renderer.
 */

import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants/ipc-channels';
import type {
  AIAPI,
  AppAPI,
  ChatBridgeAPI,
  ChatMessage,
  ChatRequestOptions,
  ElectronAPI,
  PetSettings,
  TokenUsage,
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
  onPetSettingsChanged: (callback: (settings: PetSettings) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: PetSettings) => callback(settings);
    ipcRenderer.on(IPC.PET_SETTINGS_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.PET_SETTINGS_CHANGED, handler);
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
  onComplete: (callback: (data: { requestId: string; fullText: string; usage?: TokenUsage }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      data: { requestId: string; fullText: string; usage?: TokenUsage }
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
};

const appAPI: AppAPI = {
  getVersion: (): Promise<string> => ipcRenderer.invoke(IPC.APP_GET_VERSION),
  getName: (): Promise<string> => ipcRenderer.invoke(IPC.APP_GET_NAME),
};

const electronAPI: ElectronAPI = {
  window: windowAPI,
  chat: chatAPI,
  ai: aiAPI,
  app: appAPI,
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
export type { ElectronAPI };
