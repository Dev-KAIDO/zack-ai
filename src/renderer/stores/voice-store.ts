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
import {
  type AudioDeviceItem,
  resolveMicErrorMessage,
  VoiceAudioEngine,
} from '../voice/audio-engine';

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

export interface VoiceDiagnosticEntry {
  timestamp: number;
  stage:
    | 'tts_request'
    | 'tts_resolved'
    | 'tts_playback_start'
    | 'tts_playback_done'
    | 'tts_stopped'
    | 'tts_error'
    | 'stt_start'
    | 'stt_cancelled'
    | 'stt_recorded'
    | 'stt_transcribed'
    | 'stt_error';
  characterId?: CharacterId;
  providerId?: string;
  locale?: 'ar' | 'en';
  resolvedVoiceId?: string;
  syncStrategy?: SpeechSyncStrategy;
  mimeType?: string;
  byteLength?: number;
  durationMs?: number;
  deviceId?: string;
  diagnosticReason?: string;
  warning?: string;
  error?: string;
}

const MAX_DIAGNOSTICS = 20;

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
  speakingMessageId: string | null;
  speakingAmplitude: number;
  lastSyncStrategy: SpeechSyncStrategy | null;
  missingLocaleNotice: 'ar' | 'en' | null;
  diagnostics: VoiceDiagnosticEntry[];
  micLevel: number;
  recordingStartedAt: number | null;
  error: string | null;
  initialized: boolean;

  initialize: () => Promise<void>;
  refreshProvidersAndDevices: () => Promise<void>;
  updateSettings: (patch: Partial<VoiceSettings>) => Promise<void>;
  startRecording: (languageHint?: 'ar' | 'en') => Promise<void>;
  cancelRecording: () => Promise<void>;
  stopRecordingAndTranscribe: (languageHint?: 'ar' | 'en' | 'auto') => Promise<string | null>;
  speakText: (
    text: string,
    language?: 'ar' | 'en',
    characterId?: CharacterId,
    messageId?: string
  ) => Promise<void>;
  stopSpeaking: () => void;
  clearError: () => void;
}

let voiceListenerAttached = false;
let lastAmpSent = 0;
let isStartingRecording = false;
let pendingCancelRecording = false;
let activeSpeakGeneration = 0;

function emitLipSync(amp: number): void {
  const now = performance.now();
  if (amp > 0.01 && now - lastAmpSent < 33) return;
  lastAmpSent = now;
  window.electronAPI?.voice?.sendLipSync?.(amp);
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
  speakingMessageId: null,
  speakingAmplitude: 0,
  lastSyncStrategy: null,
  missingLocaleNotice: null,
  diagnostics: [],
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
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', () => {
          void get().refreshProvidersAndDevices();
        });
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          void get().refreshProvidersAndDevices();
        });
      }
    }

    const settings = await api.getSettings();
    set({ settings, initialized: true });
    await get().refreshProvidersAndDevices();
  },

  refreshProvidersAndDevices: async () => {
    const api = window.electronAPI?.voice;
    if (!api) return;

    const prevState = get();
    const [provData, mainVoices, browserVoices, devices] = await Promise.all([
      api.listProviders(),
      api.listVoices(),
      audioEngine.listBrowserVoices().catch(() => []),
      audioEngine.listAudioDevices().catch(() => ({ inputs: [], outputs: [] })),
    ]);

    const seenIds = new Set(mainVoices.map((v) => `${v.providerId}:${v.id}`));
    const mergedVoices = [
      ...mainVoices,
      ...browserVoices.filter((bv) => !seenIds.has(`${bv.providerId}:${bv.id}`)),
    ];

    const disconnectWarnings: VoiceDiagnosticEntry[] = [];
    if (prevState.initialized) {
      if (
        prevState.settings.inputDeviceId !== 'default' &&
        !devices.inputs.some((d) => d.deviceId === prevState.settings.inputDeviceId)
      ) {
        disconnectWarnings.push({
          timestamp: Date.now(),
          stage: 'stt_start',
          deviceId: prevState.settings.inputDeviceId,
          warning: 'Selected microphone device disconnected or became unavailable.',
        });
      }
      if (
        prevState.settings.outputDeviceId !== 'default' &&
        !devices.outputs.some((d) => d.deviceId === prevState.settings.outputDeviceId)
      ) {
        disconnectWarnings.push({
          timestamp: Date.now(),
          stage: 'tts_playback_start',
          deviceId: prevState.settings.outputDeviceId,
          warning: 'Selected speaker device disconnected or became unavailable.',
        });
      }
    }

    set((s) => ({
      sttProviders: provData.stt,
      ttsProviders: provData.tts,
      voices: mergedVoices,
      inputDevices: devices.inputs,
      outputDevices: devices.outputs,
      diagnostics:
        disconnectWarnings.length > 0
          ? [...s.diagnostics, ...disconnectWarnings].slice(-MAX_DIAGNOSTICS)
          : s.diagnostics,
    }));
  },

  updateSettings: async (patch) => {
    const api = window.electronAPI?.voice;
    if (!api) return;
    const settings = await api.updateSettings(patch);
    set({ settings });
  },

  startRecording: async (languageHint = 'ar') => {
    const { settings, isRecording, isSpeaking } = get();
    if (isRecording || isStartingRecording) return;

    isStartingRecording = true;
    pendingCancelRecording = false;

    // Barge-in: immediately interrupt Zack if speaking when user begins talking (§11.4)
    if (isSpeaking && settings.bargeIn) {
      get().stopSpeaking();
    }

    set({ error: null });
    const pushDiag = (entry: Omit<VoiceDiagnosticEntry, 'timestamp'>) =>
      set((s) => ({
        diagnostics: [...s.diagnostics.slice(-(MAX_DIAGNOSTICS - 1)), { ...entry, timestamp: Date.now() }],
      }));
    pushDiag({
      stage: 'stt_start',
      providerId: settings.sttProviderId,
      deviceId: settings.inputDeviceId,
    });

    try {
      await audioEngine.startRecording(
        {
          deviceId: settings.inputDeviceId,
          noiseSuppression: settings.noiseSuppression,
        },
        (micLevel) => set({ micLevel }),
        () => {
          const msg =
            languageHint === 'en'
              ? 'Microphone device disconnected during recording.'
              : 'تم فصل المايكروفون أثناء التسجيل الصوتي.';
          void get().cancelRecording().then(() => {
            set({ error: msg });
          });
        }
      );

      // Push-to-Talk pointer may have released while getUserMedia was resolving
      if (pendingCancelRecording) {
        pendingCancelRecording = false;
        isStartingRecording = false;
        await audioEngine.stopRecording().catch(() => null);
        window.electronAPI?.chat.updateState('idle');
        return;
      }

      isStartingRecording = false;
      set({
        isRecording: true,
        recordingStartedAt: Date.now(),
      });
      window.electronAPI?.chat.updateState('listening');
      await get().refreshProvidersAndDevices();
    } catch (err) {
      isStartingRecording = false;
      pendingCancelRecording = false;
      const msg = resolveMicErrorMessage(err, languageHint);
      pushDiag({ stage: 'stt_error', providerId: settings.sttProviderId, error: msg });
      set({
        isRecording: false,
        micLevel: 0,
        error: msg,
      });
    }
  },

  cancelRecording: async () => {
    if (isStartingRecording) {
      pendingCancelRecording = true;
    }
    if (!get().isRecording && !isStartingRecording) return;

    set((s) => ({
      isRecording: false,
      micLevel: 0,
      recordingStartedAt: null,
      diagnostics: [
        ...s.diagnostics.slice(-(MAX_DIAGNOSTICS - 1)),
        { timestamp: Date.now(), stage: 'stt_cancelled' },
      ],
    }));
    await audioEngine.stopRecording().catch(() => null);
    window.electronAPI?.chat.updateState('idle');
  },

  stopRecordingAndTranscribe: async (languageHint = 'auto') => {
    if (isStartingRecording) {
      pendingCancelRecording = true;
      return null;
    }
    const { isRecording, settings } = get();
    if (!isRecording) return null;

    const pushDiag = (entry: Omit<VoiceDiagnosticEntry, 'timestamp'>) =>
      set((s) => ({
        diagnostics: [...s.diagnostics.slice(-(MAX_DIAGNOSTICS - 1)), { ...entry, timestamp: Date.now() }],
      }));

    set({ isRecording: false, micLevel: 0, recordingStartedAt: null, isTranscribing: true });
    window.electronAPI?.chat.updateState('thinking');

    try {
      const recorded = await audioEngine.stopRecording();
      if (!recorded) {
        const msg =
          languageHint === 'en'
            ? 'No microphone audio was captured. Check input device permissions or speak slightly longer.'
            : 'لم يُلتقط صوت كافٍ من المايكروفون. تحقق من أذونات المايكروفون أو تحدث لمدة أطول.';
        pushDiag({ stage: 'stt_error', providerId: settings.sttProviderId, error: 'empty-audio' });
        set({ isTranscribing: false, error: msg });
        window.electronAPI?.chat.updateState('concerned');
        return null;
      }

      pushDiag({
        stage: 'stt_recorded',
        providerId: settings.sttProviderId,
        mimeType: recorded.mimeType,
        byteLength: recorded.byteLength,
        durationMs: recorded.durationMs,
        deviceId: settings.inputDeviceId,
        locale: languageHint === 'en' || languageHint === 'ar' ? languageHint : undefined,
      });

      const api = window.electronAPI?.voice;
      if (!api) {
        set({ isTranscribing: false, error: 'Voice IPC bridge is unavailable.' });
        return null;
      }

      const reqStartMs = Date.now();
      const res = await api.transcribe({
        audioBase64: recorded.audioBase64,
        mimeType: recorded.mimeType,
        languageHint,
        providerId: settings.sttProviderId,
      });
      const reqDurationMs = Date.now() - reqStartMs;

      if (!res.text.trim()) {
        const msg =
          languageHint === 'en'
            ? 'No clear speech was detected in the recording.'
            : 'لم يتم التعرف على كلام واضح داخل التسجيل الصوتي.';
        pushDiag({
          stage: 'stt_error',
          providerId: res.providerId,
          durationMs: reqDurationMs,
          error: 'empty-transcript',
        });
        set({ isTranscribing: false, error: msg });
        window.electronAPI?.chat.updateState('idle');
        return null;
      }

      pushDiag({
        stage: 'stt_transcribed',
        providerId: res.providerId,
        durationMs: reqDurationMs,
        diagnosticReason: `len=${res.text.length}`,
      });
      set({ isTranscribing: false });
      window.electronAPI?.chat.updateState('idle');
      return res.text;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل تحويل الصوت إلى نص.';
      pushDiag({ stage: 'stt_error', providerId: settings.sttProviderId, error: msg });
      set({
        isTranscribing: false,
        error: msg,
      });
      window.electronAPI?.chat.updateState('concerned');
      return null;
    }
  },

  speakText: async (text, language, characterId, messageId) => {
    const clean = text.trim();
    if (!clean) return;

    const { settings } = get();
    const api = window.electronAPI?.voice;
    if (!api) {
      set({ error: 'Voice IPC bridge is unavailable.' });
      return;
    }

    const pushDiag = (entry: Omit<VoiceDiagnosticEntry, 'timestamp'>) =>
      set((s) => ({
        diagnostics: [...s.diagnostics.slice(-(MAX_DIAGNOSTICS - 1)), { ...entry, timestamp: Date.now() }],
      }));

    const detectedLang = language ?? detectTextLanguage(clean);
    get().stopSpeaking();
    const speakGen = ++activeSpeakGeneration;

    const activeSpeechProvider =
      settings.ttsProviderId && settings.ttsProviderId !== 'auto'
        ? settings.ttsProviderId
        : undefined;

    set({
      isSpeaking: true,
      speakingMessageId: messageId ?? null,
      speakingAmplitude: 0,
      error: null,
    });
    pushDiag({
      stage: 'tts_request',
      characterId,
      providerId: activeSpeechProvider ?? 'auto',
      locale: detectedLang,
    });
    window.electronAPI?.chat.updateState('speaking');

    const publishAmplitude = (amp: number) => {
      if (speakGen !== activeSpeakGeneration) return;
      set({ speakingAmplitude: amp });
      emitLipSync(amp);
    };

    try {
      const res = await api.synthesize({
        text: clean,
        language: detectedLang,
        characterId,
        speed: settings.speed,
        // Defer to VoiceService explicit precedence unless user selected an explicit non-default override
        providerId:
          activeSpeechProvider && activeSpeechProvider !== 'windows-sapi'
            ? activeSpeechProvider
            : undefined,
      });

      if (speakGen !== activeSpeakGeneration) {
        return;
      }

      pushDiag({
        stage: 'tts_resolved',
        characterId,
        providerId: res.providerId,
        locale: detectedLang,
        resolvedVoiceId: res.resolvedVoiceId,
        syncStrategy: res.syncStrategy,
        mimeType: res.mimeType,
        diagnosticReason: res.diagnosticReason,
      });

      set({
        lastSyncStrategy: res.syncStrategy ?? null,
        missingLocaleNotice: res.voiceLocaleMissing ?? null,
      });

      const playbackStartMs = Date.now();
      let resolvedVoiceForDiag = res.resolvedVoiceId;

      const onDone = () => {
        if (speakGen !== activeSpeakGeneration) return;
        pushDiag({
          stage: 'tts_playback_done',
          characterId,
          providerId: res.providerId,
          locale: detectedLang,
          resolvedVoiceId: resolvedVoiceForDiag,
          durationMs: Math.max(0, Date.now() - playbackStartMs),
        });
        set({ isSpeaking: false, speakingMessageId: null, speakingAmplitude: 0 });
        emitLipSync(0);
        window.electronAPI?.chat.updateState('idle');
      };

      const onPlaybackError = (reason: string) => {
        if (speakGen !== activeSpeakGeneration) return;
        pushDiag({
          stage: 'tts_error',
          characterId,
          providerId: res.providerId,
          locale: detectedLang,
          error: reason,
        });
        set({ error: reason, isSpeaking: false, speakingMessageId: null, speakingAmplitude: 0 });
        emitLipSync(0);
        window.electronAPI?.chat.updateState('concerned');
      };

      const onDeviceWarning = (warningMsg: string) => {
        if (speakGen !== activeSpeakGeneration) return;
        pushDiag({
          stage: 'tts_playback_start',
          characterId,
          providerId: res.providerId,
          deviceId: settings.outputDeviceId,
          warning: warningMsg,
        });
      };

      pushDiag({
        stage: 'tts_playback_start',
        characterId,
        providerId: res.providerId,
        mimeType: res.mimeType,
        byteLength: res.audioBase64 ? Math.floor((res.audioBase64.length * 3) / 4) : 0,
        deviceId: settings.outputDeviceId,
      });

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
          onDone,
          onPlaybackError,
          onDeviceWarning
        );
      } else {
        const fallbackMeta = await audioEngine.speakWithBrowserFallback(
          {
            text: clean,
            language: detectedLang,
            speed: res.effectiveSpeed ?? settings.speed,
            pitch: res.effectivePitch ?? 1.0,
            voiceId: res.resolvedVoiceId,
            volume: settings.volume,
            outputDeviceId: settings.outputDeviceId,
          },
          publishAmplitude,
          onDone,
          onPlaybackError,
          onDeviceWarning
        );
        if (speakGen === activeSpeakGeneration && fallbackMeta.matchedVoiceName) {
          resolvedVoiceForDiag = fallbackMeta.matchedVoiceName;
        }
      }
    } catch (err) {
      if (speakGen !== activeSpeakGeneration) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'تعذر تشغيل الصوت.';
      pushDiag({ stage: 'tts_error', characterId, locale: detectedLang, error: msg });
      set({
        isSpeaking: false,
        speakingMessageId: null,
        speakingAmplitude: 0,
        error: msg,
      });
      emitLipSync(0);
      window.electronAPI?.chat.updateState('concerned');
    }
  },

  stopSpeaking: () => {
    activeSpeakGeneration += 1;
    audioEngine.stopSpeaking(emitLipSync);
    if (get().isSpeaking || get().speakingAmplitude > 0) {
      set((s) => ({
        isSpeaking: false,
        speakingMessageId: null,
        speakingAmplitude: 0,
        diagnostics: [
          ...s.diagnostics.slice(-(MAX_DIAGNOSTICS - 1)),
          { timestamp: Date.now(), stage: 'tts_stopped' },
        ],
      }));
      window.electronAPI?.chat.updateState('idle');
    }
  },

  clearError: () => set({ error: null }),
}));
