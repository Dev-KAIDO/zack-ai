/**
 * Voice IPC Handlers — STT, TTS, audio settings, and lip-sync bridge to pet window.
 *
 * @module main/ipc/voice-handlers
 */

import { BrowserWindow, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import { VALID_CHARACTER_IDS } from '../storage/preferences-store';
import type { CharacterId } from '../../shared/characters/catalog';
import type {
  VoiceSettings,
  VoiceSynthesisRequest,
  VoiceTranscriptionRequest,
} from '../../shared/types';
import type { PreferencesStore } from '../storage/preferences-store';
import type { VoiceService } from '../voice/service';
import { validateSender } from './validator';

export function setupVoiceIPC(deps: {
  mainWindow: BrowserWindow;
  petWindow: BrowserWindow;
  voiceService: VoiceService;
  preferences: PreferencesStore;
}): void {
  const { mainWindow, petWindow, voiceService, preferences } = deps;

  ipcMain.handle(IPC.VOICE_GET_SETTINGS, (event) => {
    if (!validateSender(event)) return voiceService.getSettings();
    return voiceService.getSettings();
  });

  ipcMain.handle(IPC.VOICE_UPDATE_SETTINGS, (event, patch: unknown) => {
    if (!validateSender(event)) return voiceService.getSettings();
    const safePatch =
      typeof patch === 'object' && patch !== null ? (patch as Partial<VoiceSettings>) : {};
    const updated = voiceService.updateSettings(safePatch);
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC.VOICE_SETTINGS_CHANGED, updated);
    }
    return updated;
  });

  ipcMain.handle(IPC.VOICE_LIST_PROVIDERS, async (event) => {
    if (!validateSender(event)) return { stt: [], tts: [] };
    return voiceService.listProviders();
  });

  ipcMain.handle(IPC.VOICE_LIST_VOICES, async (event) => {
    if (!validateSender(event)) return [];
    return voiceService.listVoices();
  });

  ipcMain.handle(IPC.VOICE_TRANSCRIBE, async (event, req: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const data = req as Partial<VoiceTranscriptionRequest> | null;
    if (!data || typeof data.audioBase64 !== 'string' || !data.audioBase64) {
      throw new Error('بيانات الصوت غير صالحة.');
    }
    return voiceService.transcribe({
      audioBase64: data.audioBase64,
      mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'audio/webm',
      languageHint:
        data.languageHint === 'ar' || data.languageHint === 'en' ? data.languageHint : 'auto',
      providerId: typeof data.providerId === 'string' ? data.providerId : undefined,
    });
  });

  ipcMain.handle(IPC.VOICE_SYNTHESIZE, async (event, req: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const data = req as Partial<VoiceSynthesisRequest> | null;
    if (!data || typeof data.text !== 'string') {
      throw new Error('النص المطلوب نطقه غير صالح.');
    }
    return voiceService.synthesize({
      text: data.text,
      language: data.language === 'ar' || data.language === 'en' ? data.language : undefined,
      voiceId: typeof data.voiceId === 'string' ? data.voiceId : undefined,
      speed: typeof data.speed === 'number' ? data.speed : undefined,
      pitch: typeof data.pitch === 'number' ? data.pitch : undefined,
      characterId:
        typeof data.characterId === 'string' && VALID_CHARACTER_IDS.has(data.characterId)
          ? (data.characterId as CharacterId)
          : undefined,
      providerId: typeof data.providerId === 'string' ? data.providerId : undefined,
    });
  });

  ipcMain.on(IPC.VOICE_LIP_SYNC, (event, amplitude: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof amplitude !== 'number' || !Number.isFinite(amplitude)) return;
    const petCfg = preferences.getPetSettings();
    if (!petCfg.visible || petCfg.mode === 'hidden') return;

    const clamped = Math.min(Math.max(amplitude, 0), 1);
    petWindow.webContents.send(IPC.LIP_SYNC_CHANGED, clamped);
  });

  log.info('Voice IPC handlers registered');
}
