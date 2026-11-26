/**
 * Preload script for the Pet Overlay Window.
 *
 * Exposes sandbox-safe IPC controls for click-through, positioning,
 * and receiving character mood/state/bubble events.
 */

import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants/ipc-channels';
import type { PetAPI } from '../shared/types';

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
};

contextBridge.exposeInMainWorld('petAPI', petAPI);
export type { PetAPI };
