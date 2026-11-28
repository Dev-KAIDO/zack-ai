/**
 * Chat ↔ Pet Bridge IPC Handlers.
 *
 * Validates payloads and respects companion mode/mute preferences before
 * forwarding mood updates, state changes, and speech-bubble text to the pet.
 *
 * @module main/ipc/chat-handlers
 */

import { BrowserWindow, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { CharacterState } from '../../shared/types';
import type { PreferencesStore } from '../storage/preferences-store';
import { validateSender } from './validator';

const VALID_CHARACTER_STATES: ReadonlySet<string> = new Set<CharacterState>([
  'idle',
  'thinking',
  'talking',
  'listening',
  'happy',
  'sad',
  'excited',
  'sleeping',
  'dragging',
  'curious',
]);

const MAX_BUBBLE_TEXT_LENGTH = 200;

/**
 * Register IPC handlers that bridge chat ↔ pet communication.
 */
export function setupChatBridgeIPC(petWindow: BrowserWindow, preferences: PreferencesStore): void {
  ipcMain.on(IPC.CHAT_MOOD_UPDATE, (event, mood: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof mood !== 'string' || !VALID_CHARACTER_STATES.has(mood)) return;
    const settings = preferences.getPetSettings();
    if (!settings.visible || settings.mode === 'hidden') return;
    petWindow.webContents.send(IPC.MOOD_CHANGED, mood);
  });

  ipcMain.on(IPC.CHAT_STATE_UPDATE, (event, state: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof state !== 'string' || !VALID_CHARACTER_STATES.has(state)) return;
    const settings = preferences.getPetSettings();
    if (!settings.visible || settings.mode === 'hidden') return;
    petWindow.webContents.send(IPC.STATE_CHANGED, state);
  });

  ipcMain.on(IPC.PET_BUBBLE_TEXT, (event, text: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof text !== 'string') return;
    const settings = preferences.getPetSettings();
    // Suppress proactive bubbles in Quiet, Focus, Hidden, or Muted state (Master Plan §4.2)
    if (!settings.visible || settings.muted || settings.mode === 'quiet' || settings.mode === 'focus' || settings.mode === 'hidden') {
      return;
    }
    const trimmed = text.trim().slice(0, MAX_BUBBLE_TEXT_LENGTH);
    if (!trimmed) return;
    petWindow.webContents.send(IPC.BUBBLE_SHOW, trimmed);
  });

  log.info('Chat bridge IPC handlers registered');
}
