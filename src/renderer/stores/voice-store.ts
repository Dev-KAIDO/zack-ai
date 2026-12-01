/**
 * Voice Store — Zustand state for STT recording, TTS speaking, barge-in,
 * audio device selection, and amplitude lip-sync streaming.
 *
 * @module renderer/stores/voice-store
 */

import { create } from 'zustand';
import type { CharacterId } from '../../shared/characters/catalog';
import type {
  SpeechSyncStrategy,
  STTProviderInfo,
  TTSProviderInfo,
  VoiceProfileInfo,
  VoiceSettings,
} from '../../shared/types';
import { type AudioDeviceItem, VoiceAudioEngine } from '../voice/audio-engine';

const DEFAULT_SETTINGS: VoiceSettings = {
  sttProviderId: 'gemini-stt',
  ttsProviderId: 'windows-sapi',
  voiceId: '',
  speed: 1.0,
  volume: 0.9,
  autoSpeak: false,
  pushToTalk: false,
  bargeIn: true,
  noiseSuppression: true,
  inputDeviceId: 'default',
  outputDeviceId: 'default',
};

const audioEngine = new VoiceAudioEngine();

interface VoiceState {
  settings: VoiceSettings;
  sttProviders: STTProviderInfo[];
  ttsProviders: TTSProviderInfo[];
  voices: VoiceProfileInfo[];
  inputDevices: AudioDeviceItem[];
  outputDevices: AudioDeviceItem[];

  isRecording: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  speakingAmplitude: number;
  lastSyncStrategy: SpeechSyncStrategy | null;
  missingLocaleNotice: 'ar' | 'en' | null;
  micLevel: number;
  recordingStartedAt: number | null;
  error: string | null;
  initialized: boolean;

  initialize: () => Promise<void>;
  refreshProvidersAndDevices: () => Promise<void>;
  updateSettings: (patch: Partial<VoiceSettings>) => Promise<void>;
  startRecording: () => Promise<void>;
  stopRecordingAndTranscribe: (languageHint?: 'ar' | 'en' | 'auto') => Promise<string | null>;
  speakText: (text: string, language?: 'ar' | 'en', characterId?: CharacterId) => Promise<void>;
  stopSpeaking: () => void;
  clearError: () => void;
}

let voiceListenerAttached = false;
let lastAmpSent = 0;

function emitLipSync(amp: number): void {
  const now = performance.now();
  if (amp > 0.01 && now - lastAmpSent < 33) return;
  lastAmpSent = now;
  window.electronAPI?.voice?.sendLipSync(amp);
}

function detectTextLanguage(text: string): 'ar' | 'en' {
  return /[\u0600-\u06FF]/.test(text) ? 'ar' : 'en';
}

export const useVoiceStore = create<VoiceState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  sttProviders: [],
  ttsProviders: [],
  voices: [],
  inputDevices: [],
  outputDevices: [],

  isRecording: false,
  isTranscribing: false,
  isSpeaking: false,
  speakingAmplitude: 0,
  lastSyncStrategy: null,
  missingLocaleNotice: null,
  micLevel: 0,
  recordingStartedAt: null,
  error: null,
  initialized: false,

  initialize: async () => {
    const api = window.electronAPI?.voice;
    if (!api) return;

    if (!voiceListenerAttached) {
      voiceListenerAttached = true;
      api.onSettingsChanged((settings) => set({ settings }));
    }

    const settings = await api.getSettings();
    set({ settings, initialized: true });
    await get().refreshProvidersAndDevices();
  },

  refreshProvidersAndDevices: async () => {
    const api = window.electronAPI?.voice;
    if (!api) return;

    const [provData, voices, devices] = await Promise.all([
      api.listProviders(),
      api.listVoices(),
      audioEngine.listAudioDevices().catch(() => ({ inputs: [], outputs: [] })),
    ]);

    set({
      sttProviders: provData.stt,
      ttsProviders: provData.tts,
      voices,
      inputDevices: devices.inputs,
      outputDevices: devices.outputs,
    });
  },

  updateSettings: async (patch) => {
    const api = window.electronAPI?.voice;
    if (!api) return;
    const settings = await api.updateSettings(patch);
    set({ settings });
  },

  startRecording: async () => {
    const { settings, isRecording, isSpeaking } = get();
    if (isRecording) return;

    // Barge-in: immediately interrupt Zack if speaking when user begins talking (§11.4)
    if (isSpeaking && settings.bargeIn) {
      get().stopSpeaking();
    }

    set({ error: null });
    try {
      await audioEngine.startRecording(
        {
          deviceId: settings.inputDeviceId,
          noiseSuppression: settings.noiseSuppression,
        },
        (micLevel) => set({ micLevel })
      );

      set({
        isRecording: true,
        recordingStartedAt: Date.now(),
      });
      window.electronAPI?.chat.updateState('listening');
      await get().refreshProvidersAndDevices();
    } catch (err) {
      set({
        isRecording: false,
        micLevel: 0,
        error:
          err instanceof Error
            ? err.message
            : 'تعذر الوصول إلى المايكروفون. تحقق من أذونات النظام.',
      });
    }
  },

  stopRecordingAndTranscribe: async (languageHint = 'auto') => {
    const { isRecording, settings } = get();
    if (!isRecording) return null;

    set({ isRecording: false, micLevel: 0, recordingStartedAt: null, isTranscribing: true });
    window.electronAPI?.chat.updateState('thinking');

    try {
      const recorded = await audioEngine.stopRecording();
      if (!recorded) {
        set({ isTranscribing: false });
        window.electronAPI?.chat.updateState('idle');
        return null;
      }

      const api = window.electronAPI?.voice;
      if (!api) {
        set({ isTranscribing: false });
        return null;
      }

      const res = await api.transcribe({
        audioBase64: recorded.audioBase64,
        mimeType: recorded.mimeType,
        languageHint,
        providerId: settings.sttProviderId,
      });

      set({ isTranscribing: false });
      window.electronAPI?.chat.updateState('idle');
      return res.text;
    } catch (err) {
      set({
        isTranscribing: false,
        error: err instanceof Error ? err.message : 'فشل تحويل الصوت إلى نص.',
      });
      window.electronAPI?.chat.updateState('sad');
      return null;
    }
  },

  speakText: async (text, language, characterId) => {
    const clean = text.trim();
    if (!clean) return;

    const { settings } = get();
    const api = window.electronAPI?.voice;
    if (!api) return;

    const detectedLang = language ?? detectTextLanguage(clean);
    get().stopSpeaking();

    set({ isSpeaking: true, speakingAmplitude: 0, error: null });
    window.electronAPI?.chat.updateState('talking');

    const publishAmplitude = (amp: number) => {
      set({ speakingAmplitude: amp });
      emitLipSync(amp);
    };

    try {
      const res = await api.synthesize({
        text: clean,
        language: detectedLang,
        characterId,
        speed: settings.speed,
        providerId: settings.ttsProviderId,
      });

      set({
        lastSyncStrategy: res.syncStrategy ?? null,
        missingLocaleNotice: res.voiceLocaleMissing ?? null,
      });

      const onDone = () => {
        set({ isSpeaking: false, speakingAmplitude: 0 });
        emitLipSync(0);
        window.electronAPI?.chat.updateState('idle');
      };

      if (res.audioBase64 && !res.useBrowserSpeechFallback) {
        await audioEngine.playWavWithLipSync(
          {
            audioBase64: res.audioBase64,
            mimeType: res.mimeType,
            volume: settings.volume,
            outputDeviceId: settings.outputDeviceId,
            frames: res.frames,
          },
          publishAmplitude,
          onDone
        );
      } else {
        audioEngine.speakWithBrowserFallback(
          {
            text: clean,
            language: detectedLang,
            speed: res.effectiveSpeed ?? settings.speed,
            pitch: res.effectivePitch ?? 1.0,
            voiceId: res.resolvedVoiceId,
            volume: settings.volume,
          },
          publishAmplitude,
          onDone
        );
      }
    } catch (err) {
      set({
        isSpeaking: false,
        speakingAmplitude: 0,
        error: err instanceof Error ? err.message : 'تعذر تشغيل الصوت.',
      });
      emitLipSync(0);
      window.electronAPI?.chat.updateState('idle');
    }
  },

  stopSpeaking: () => {
    audioEngine.stopSpeaking(emitLipSync);
    if (get().isSpeaking || get().speakingAmplitude > 0) {
      set({ isSpeaking: false, speakingAmplitude: 0 });
      window.electronAPI?.chat.updateState('idle');
    }
  },

  clearError: () => set({ error: null }),
}));
