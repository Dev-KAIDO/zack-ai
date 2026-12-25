/**
 * Preload script for the Pet Overlay Window.
 *
 * Exposes sandbox-safe IPC controls for click-through, positioning,
 * companion settings, and receiving character mood/state/bubble events.
 */

import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants/ipc-channels';
import type { PetAPI, PetSettings } from '../shared/types';

const petAPI: PetAPI = {
  setIgnoreMouseEvents: (ignore: boolean, options?: { forward: boolean }) => {
    ipcRenderer.send(IPC.PET_SET_IGNORE_MOUSE, ignore, options);
  },

  setPosition: (x: number, y: number) => {
    ipcRenderer.send(IPC.PET_SET_POSITION, x, y);
  },

  getPosition: (): Promise<[number, number]> => {
    return ipcRenderer.invoke(IPC.PET_GET_POSITION);
  },

  getScreenSize: (): Promise<{ width: number; height: number }> => {
    return ipcRenderer.invoke(IPC.PET_GET_SCREEN_SIZE);
  },

  getOverlayContext: () => {
    return ipcRenderer.invoke(IPC.PET_GET_OVERLAY_CONTEXT);
  },

  notifyManualInteraction: () => {
    ipcRenderer.send(IPC.PET_MANUAL_INTERACTION);
  },

  focusMainWindow: () => {
    ipcRenderer.send(IPC.PET_FOCUS_MAIN);
  },

  setFocusable: (focusable: boolean) => {
    ipcRenderer.send(IPC.PET_SET_FOCUSABLE, focusable);
  },

  sendQuickPrompt: (text: string) => {
    ipcRenderer.send(IPC.PET_QUICK_PROMPT, text);
  },

  getSettings: (): Promise<PetSettings> => {
    return ipcRenderer.invoke(IPC.PET_GET_SETTINGS);
  },

  onSettingsChanged: (callback: (settings: PetSettings) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: PetSettings) => callback(settings);
    ipcRenderer.on(IPC.PET_SETTINGS_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.PET_SETTINGS_CHANGED, handler);
  },

  onMoodChanged: (callback: (mood: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, mood: string) => callback(mood);
    ipcRenderer.on(IPC.MOOD_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.MOOD_CHANGED, handler);
  },

  onStateChanged: (callback: (state: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: string) => callback(state);
    ipcRenderer.on(IPC.STATE_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.STATE_CHANGED, handler);
  },

  onBubbleText: (callback: (text: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, text: string) => callback(text);
    ipcRenderer.on(IPC.BUBBLE_SHOW, handler);
    return () => ipcRenderer.removeListener(IPC.BUBBLE_SHOW, handler);
  },

  onLipSync: (callback: (amplitude: number) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, amplitude: number) => callback(amplitude);
    ipcRenderer.on(IPC.LIP_SYNC_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.LIP_SYNC_CHANGED, handler);
  },
};

contextBridge.exposeInMainWorld('petAPI', petAPI);
export type { PetAPI };
