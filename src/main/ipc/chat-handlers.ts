/**
 * Chat ↔ Pet Bridge IPC Handlers.
 *
 * Validates payloads and forwards mood updates, state changes, and
 * speech-bubble text from the chat renderer to the pet overlay window.
 *
 * @module main/ipc/chat-handlers
 */

import { BrowserWindow, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { CharacterState } from '../../shared/types';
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
export function setupChatBridgeIPC(petWindow: BrowserWindow): void {
  ipcMain.on(IPC.CHAT_MOOD_UPDATE, (event, mood: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof mood !== 'string' || !VALID_CHARACTER_STATES.has(mood)) return;
    petWindow.webContents.send(IPC.MOOD_CHANGED, mood);
  });

  ipcMain.on(IPC.CHAT_STATE_UPDATE, (event, state: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof state !== 'string' || !VALID_CHARACTER_STATES.has(state)) return;
    petWindow.webContents.send(IPC.STATE_CHANGED, state);
  });

  ipcMain.on(IPC.PET_BUBBLE_TEXT, (event, text: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof text !== 'string') return;
    const trimmed = text.trim().slice(0, MAX_BUBBLE_TEXT_LENGTH);
    if (!trimmed) return;
    petWindow.webContents.send(IPC.BUBBLE_SHOW, trimmed);
  });

  log.info('Chat bridge IPC handlers registered');
}
