import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

vi.mock('electron', () => ({
  safeStorage: { isEncryptionAvailable: () => true },
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { ProviderRegistry } from '../../src/main/providers/registry';
import type { AIProvider } from '../../src/main/providers/types';
import {
  PermissionPolicyService,
  type PermissionsBackend,
} from '../../src/main/security/permission-policy';
import {
  DEFAULT_VOICE_SETTINGS,
  mergeVoiceSettings,
  PreferencesStore,
  type PreferencesBackend,
} from '../../src/main/storage/preferences-store';
import {
  resolveVoiceSynthesisPlan,
  VoiceService,
} from '../../src/main/voice/service';
import { GeminiSTTProvider } from '../../src/main/voice/stt-gemini';
import { computeWavLipSyncFrames } from '../../src/main/voice/tts-windows';
import { resolveMicErrorMessage, VoiceAudioEngine } from '../../src/renderer/voice/audio-engine';
import { SecureStorage } from '../../src/main/providers/secure-storage';
import { CHARACTER_CATALOG } from '../../src/shared/characters/catalog';
import { resolveSpeechTelemetrySample } from '../../src/shared/celestial/speech-telemetry';
import { useVoiceStore } from '../../src/renderer/stores/voice-store';

function createMemBackend<T = unknown>(): { get(k: string): T | undefined; set(k: string, v: T): void } {
  const m = new Map<string, T>();
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      m.set(k, v);
    },
  };
}

function buildSyntheticWav(samples: number[], sampleRate = 8000): Buffer {
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(samples[i], 44 + i * 2);
  }
  return buf;
}

describe('Voice Service, WAV Lip-Sync, and Gemini STT', () => {
  it('computes accurate RMS lip-sync amplitude frames from PCM WAV audio', () => {
    // 40ms silent @ 8kHz = 320 samples, followed by 40ms loud wave = 320 samples
    const samples = [
      ...new Array(320).fill(0),
      ...new Array(320).fill(0).map((_, i) => (i % 2 === 0 ? 16000 : -16000)),
    ];
    const wav = buildSyntheticWav(samples, 8000);
    const frames = computeWavLipSyncFrames(wav, 40);

    expect(frames.length).toBeGreaterThanOrEqual(2);
    expect(frames[0].amplitude).toBe(0);
    expect(frames[1].amplitude).toBeGreaterThan(0.8);
  });

  it('clamps speed and volume safely in mergeVoiceSettings', () => {
    const merged = mergeVoiceSettings(DEFAULT_VOICE_SETTINGS, {
      speed: 99,
      volume: -2,
      autoSpeak: true,
      bargeIn: false,
    });
    expect(merged.speed).toBe(1.5);
    expect(merged.volume).toBe(0);
    expect(merged.autoSpeak).toBe(true);
    expect(merged.bargeIn).toBe(false);
  });

  it('transcribes audio via configured Gemini provider and rejects empty/unconfigured requests', async () => {
    const registry = new ProviderRegistry();
    const unconfiguredProvider: AIProvider = {
      id: 'gemini',
      name: 'Gemini',
      nameAr: 'جيميني',
      description: '',
      website: '',
      isConfigured: async () => false,
      configure: async () => true,
      removeCredentials: async () => {},
      getModels: () => [],
      chat: async () => ({ text: 'مرحباً زاك', model: 'gemini-2.5-flash' }),
      chatStream: async () => ({ text: '', model: 'gemini-2.5-flash' }),
    };
    registry.register(unconfiguredProvider);

    const stt = new GeminiSTTProvider(registry);
    expect(await stt.isAvailable()).toBe(false);
    await expect(stt.transcribe({ audioBase64: 'AAAA', mimeType: 'audio/webm' })).rejects.toThrow();

    // Now simulate configured provider
    unconfiguredProvider.isConfigured = async () => true;
    expect(await stt.isAvailable()).toBe(true);
    const res = await stt.transcribe({
      audioBase64: 'AAAA',
      mimeType: 'audio/webm',
      languageHint: 'ar',
    });
    expect(res.text).toBe('مرحباً زاك');
    expect(res.isCloud).toBe(true);
  });

  it('persists voice settings and records transcription audit event in VoiceService', async () => {
    const registry = new ProviderRegistry();
    registry.register({
      id: 'gemini',
      name: 'Gemini',
      nameAr: 'جيميني',
      description: '',
      website: '',
      isConfigured: async () => true,
      configure: async () => true,
      removeCredentials: async () => {},
      getModels: () => [],
      chat: async () => ({ text: 'Hello Zack', model: 'gemini-2.5-flash' }),
      chatStream: async () => ({ text: '', model: 'gemini-2.5-flash' }),
    });

    const preferences = new PreferencesStore(createMemBackend() as unknown as PreferencesBackend);
    const permissions = new PermissionPolicyService(
      createMemBackend() as unknown as PermissionsBackend
    );
    const service = new VoiceService({ providerRegistry: registry, preferences, permissions });

    const updated = service.updateSettings({ autoSpeak: true, speed: 1.2 });
    expect(updated.autoSpeak).toBe(true);
    expect(updated.speed).toBe(1.2);

    const res = await service.transcribe({ audioBase64: 'AAAA', mimeType: 'audio/webm' });
    expect(res.text).toBe('Hello Zack');
    expect(permissions.getAuditLog().some((e) => e.action === 'voice_transcribe')).toBe(true);
  });

  it('applies per-character TTS voice overrides, rate scaling, missing-locale notices, and telemetry labels (AUD-011, AUD-012)', async () => {
    const registry = new ProviderRegistry();
    const preferences = new PreferencesStore(createMemBackend() as unknown as PreferencesBackend);
    const permissions = new PermissionPolicyService(
      createMemBackend() as unknown as PermissionsBackend
    );
    const service = new VoiceService({ providerRegistry: registry, preferences, permissions });

    let capturedReq: Record<string, unknown> | null = null;
    service.registerTTS({
      id: 'mock-sapi',
      name: 'Mock SAPI',
      isCloud: false,
      description: 'Mock',
      isAvailable: async () => true,
      listVoices: async () => [
        { id: 'Microsoft George', name: 'Microsoft George', locale: 'en-GB', providerId: 'mock-sapi' },
      ],
      synthesize: async (req) => {
        capturedReq = req as unknown as Record<string, unknown>;
        return {
          providerId: 'mock-sapi',
          mimeType: 'audio/wav',
          audioBase64: 'QQ==',
          frames: [{ timeMs: 0, amplitude: 0.72 }],
          syncStrategy: 'rms-envelope-approx',
          voiceLocaleMissing: req.language === 'ar' ? 'ar' : undefined,
        };
      },
    });

    service.updateSettings({
      ttsProviderId: 'mock-sapi',
      speed: 1.0,
      characterVoices: {
        moon: { voiceIdEn: 'Microsoft George', rateMultiplier: 0.85, pitch: 0.92 },
      },
    });

    const moonEn = await service.synthesize({
      text: 'Focus calmly on this theorem.',
      language: 'en',
      characterId: 'moon',
    });

    expect(capturedReq?.voiceId).toBe('Microsoft George');
    expect(moonEn.resolvedVoiceId).toBe('Microsoft George');
    expect(moonEn.effectiveSpeed).toBe(0.85);
    expect(moonEn.effectivePitch).toBe(0.92);
    expect(moonEn.syncStrategy).toBe('rms-envelope-approx');

    const arFallback = await service.synthesize({
      text: 'مرحباً بالقمر',
      language: 'ar',
      characterId: 'moon',
    });
    expect(arFallback.voiceLocaleMissing).toBe('ar');

    // Speech telemetry strategy labeling
    const visemeSample = resolveSpeechTelemetrySample({ amplitude: 0.4, viseme: 'aa' });
    expect(visemeSample.syncStrategy).toBe('viseme');
    expect(visemeSample.luminescenceBoost).toBeGreaterThan(0.5);

    const rmsSample = resolveSpeechTelemetrySample({ amplitude: 0.8 }, 'rms-envelope-approx');
    expect(rmsSample.syncStrategy).toBe('rms-envelope-approx');
    expect(rmsSample.amplitude).toBe(0.8);
  });

  it('enforces explicit TTS provider precedence and logs safe fallback diagnostics on provider errors', async () => {
    const registry = new ProviderRegistry();
    const preferences = new PreferencesStore(createMemBackend() as unknown as PreferencesBackend);
    const permissions = new PermissionPolicyService(
      createMemBackend() as unknown as PermissionsBackend
    );
    const service = new VoiceService({ providerRegistry: registry, preferences, permissions });

    // Precedence check 1: character catalog default applies when settings keep system default or 'auto'
    const baseSettings = preferences.getVoiceSettings();
    const charDefaultPlan = resolveVoiceSynthesisPlan(
      { text: 'hi', characterId: 'mars' },
      baseSettings,
      'earth',
      (id) =>
        ({
          id: id ?? 'mars',
          voice: {
            providerPreference: 'custom-char-tts',
            rateMultiplier: 1.0,
            pitch: 1.0,
            preferredLocale: 'en',
          },
        }) as unknown as ReturnType<typeof import('../../src/shared/characters/catalog').getCharacterProfile>
    );
    expect(charDefaultPlan.providerId).toBe('custom-char-tts');
    expect(charDefaultPlan.providerResolutionSource).toBe('character-default');

    // Precedence check 2: explicit global selection overrides catalog default
    const globalPlan = resolveVoiceSynthesisPlan(
      { text: 'hi', characterId: 'mars' },
      { ...baseSettings, ttsProviderId: 'browser-speech' },
      'earth',
      (id) =>
        ({
          id: id ?? 'mars',
          voice: {
            providerPreference: 'custom-char-tts',
            rateMultiplier: 1.0,
            pitch: 1.0,
            preferredLocale: 'en',
          },
        }) as unknown as ReturnType<typeof import('../../src/shared/characters/catalog').getCharacterProfile>
    );
    expect(globalPlan.providerId).toBe('browser-speech');
    expect(globalPlan.providerResolutionSource).toBe('global-explicit');

    // Precedence check 3: per-character override beats explicit global choice
    const overridePlan = resolveVoiceSynthesisPlan(
      { text: 'hi', characterId: 'mars' },
      {
        ...baseSettings,
        ttsProviderId: 'browser-speech',
        characterVoices: { mars: { providerPreference: 'user-mars-tts' } },
      },
      'earth'
    );
    expect(overridePlan.providerId).toBe('user-mars-tts');
    expect(overridePlan.providerResolutionSource).toBe('character-override');

    // Precedence check 4: explicit non-'auto' request overrides everything
    const reqPlan = resolveVoiceSynthesisPlan(
      { text: 'hi', characterId: 'mars', providerId: 'windows-sapi' },
      {
        ...baseSettings,
        ttsProviderId: 'browser-speech',
        characterVoices: { mars: { providerPreference: 'user-mars-tts' } },
      },
      'earth'
    );
    expect(reqPlan.providerId).toBe('windows-sapi');
    expect(reqPlan.providerResolutionSource).toBe('explicit-request');

    // Fallback test when a TTS provider throws
    service.registerTTS({
      id: 'failing-tts',
      name: 'Failing TTS',
      isCloud: false,
      description: 'Throws',
      isAvailable: async () => true,
      listVoices: async () => [],
      synthesize: async () => {
        throw new Error('Synthetic SAPI device crash');
      },
    });
    service.updateSettings({ ttsProviderId: 'failing-tts' });
    const recovered = await service.synthesize({ text: 'Hello Zack', language: 'en', characterId: 'earth' });
    expect(recovered.providerId).toBe('browser-speech');
    expect(recovered.useBrowserSpeechFallback).toBe(true);
    expect(recovered.diagnosticReason).toBe('provider-error-fallback:failing-tts');
  });

  it('resolves Arabic & English TTS synthesis plans for all 6 celestial characters + mic error states', () => {
    for (const char of CHARACTER_CATALOG) {
      const planAr = resolveVoiceSynthesisPlan(
        { text: 'مرحبا', language: 'ar', characterId: char.id },
        DEFAULT_VOICE_SETTINGS
      );
      const planEn = resolveVoiceSynthesisPlan(
        { text: 'Hello', language: 'en', characterId: char.id },
        DEFAULT_VOICE_SETTINGS
      );
      expect(planAr.charId).toBe(char.id);
      expect(planAr.targetLang).toBe('ar');
      expect(planEn.targetLang).toBe('en');
      expect(planAr.effectiveSpeed).toBeGreaterThanOrEqual(0.7);
      expect(planAr.effectiveSpeed).toBeLessThanOrEqual(1.5);
      expect(planAr.effectivePitch).toBeGreaterThanOrEqual(0.8);
    }

    const deniedAr = resolveMicErrorMessage({ name: 'NotAllowedError' }, 'ar');
    const missingEn = resolveMicErrorMessage({ name: 'NotFoundError' }, 'en');
    expect(deniedAr).toContain('رفض');
    expect(missingEn).toContain('No microphone input device');
  });

  it('blocks cloud neural TTS unless explicit cloudTtsOptIn is enabled and extracts WAV frames when opted in', async () => {
    const registry = new ProviderRegistry();
    const preferences = new PreferencesStore(createMemBackend() as unknown as PreferencesBackend);
    const permissions = new PermissionPolicyService(
      createMemBackend() as unknown as PermissionsBackend
    );
    const secretMap = new Map<string, string>();
    const secrets = new SecureStorage({
      store: {
        get: (k) => secretMap.get(k),
        set: (k, v) => secretMap.set(k, v),
        delete: (k) => secretMap.delete(k),
        has: (k) => secretMap.has(k),
      },
      encryption: {
        isEncryptionAvailable: () => true,
        encryptString: (s) => Buffer.from(s, 'utf8'),
        decryptString: (b) => b.toString('utf8'),
      },
    });
    secrets.storeSecret('provider.openai.apiKey', 'sk-test-valid-mock-key-123456');

    const service = new VoiceService({
      providerRegistry: registry,
      preferences,
      permissions,
      secretStorage: secrets,
    });

    // Cloud TTS must NOT run silently when cloudTtsOptIn is false
    service.updateSettings({ ttsProviderId: 'openai-tts', cloudTtsOptIn: false });
    const blocked = await service.synthesize({
      text: 'مرحبا زاك',
      language: 'ar',
      characterId: 'earth',
    });
    expect(blocked.providerId).toBe('browser-speech');
    expect(blocked.useBrowserSpeechFallback).toBe(true);
    expect(blocked.diagnosticReason).toBe('cloud-tts-opt-in-required:openai-tts');

    // When explicitly opted in, uses OpenAI WAV neural TTS endpoint safely
    const synthWav = buildSyntheticWav([0, 14000, -14000, 12000], 8000);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => synthWav.buffer.slice(synthWav.byteOffset, synthWav.byteOffset + synthWav.byteLength),
    });
    const prevFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      service.updateSettings({ cloudTtsOptIn: true });
      const res = await service.synthesize({
        text: 'مرحبا زاك',
        language: 'ar',
        characterId: 'earth',
      });
      expect(res.providerId).toBe('openai-tts');
      expect(res.mimeType).toBe('audio/wav');
      expect(res.audioBase64).toBeTruthy();
      expect(res.frames.length).toBeGreaterThan(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it('settles WAV playback once on error without firing false done callback', async () => {
    const prevAudio = globalThis.Audio;
    const prevUrl = globalThis.URL;
    let capturedAudio: {
      volume: number;
      pause: () => void;
      src: string;
      onended: (() => void) | null;
      onerror: (() => void) | null;
      error?: { code: number; message: string };
      play: () => Promise<void>;
    } | null = null;

    globalThis.URL = {
      ...prevUrl,
      createObjectURL: vi.fn(() => 'blob:mock-audio-url'),
      revokeObjectURL: vi.fn(),
    } as unknown as typeof URL;

    globalThis.Audio = vi.fn(() => {
      capturedAudio = {
        volume: 1,
        pause: vi.fn(),
        src: '',
        onended: null,
        onerror: null,
        error: { code: 4, message: 'Mock decode fail' },
        play: vi.fn(async () => {
          capturedAudio?.onerror?.();
          throw new Error('NotSupportedError');
        }),
      };
      return capturedAudio;
    }) as unknown as typeof Audio;

    try {
      const engine = new VoiceAudioEngine();
      const onAmp = vi.fn();
      const onDone = vi.fn();
      const onErr = vi.fn();

      await engine.playWavWithLipSync(
        {
          audioBase64: buildSyntheticWav([0, 12000], 8000).toString('base64'),
          mimeType: 'audio/wav',
          volume: 0.8,
          frames: [{ timeMs: 0, amplitude: 0.5 }],
        },
        onAmp,
        onDone,
        onErr
      );

      expect(onErr).toHaveBeenCalledTimes(1);
      expect(onDone).not.toHaveBeenCalled();
    } finally {
      globalThis.Audio = prevAudio;
      globalThis.URL = prevUrl;
    }
  });

  it('reports explicit error when Chromium speechSynthesis stays idle instead of failing silently', async () => {
    vi.useFakeTimers();
    const prevWindow = globalThis.window;
    const prevUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;

    class MockUtterance {
      lang = '';
      rate = 1;
      pitch = 1;
      volume = 1;
      voice: unknown = null;
      onstart: (() => void) | null = null;
      onboundary: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      constructor(public text: string) {}
    }

    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance;
    (globalThis as Record<string, unknown>).window = {
      speechSynthesis: {
        speaking: false,
        pending: false,
        getVoices: () => [{ name: 'English Desktop', lang: 'en-US', voiceURI: 'en-US' }],
        speak: vi.fn(),
        cancel: vi.fn(),
      },
    };

    try {
      const engine = new VoiceAudioEngine();
      const onAmp = vi.fn();
      const onDone = vi.fn();
      const onErr = vi.fn();
      const onWarn = vi.fn();

      const speakPromise = engine.speakWithBrowserFallback(
        { text: 'مرحبا بك', language: 'ar', speed: 1, volume: 0.9 },
        onAmp,
        onDone,
        onErr,
        onWarn
      );
      await vi.advanceTimersByTimeAsync(2500);
      await speakPromise;

      expect(onErr).toHaveBeenCalledTimes(1);
      expect(onErr.mock.calls[0][0]).toContain('Arabic');
      expect(onDone).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      (globalThis as Record<string, unknown>).window = prevWindow;
      (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = prevUtterance;
    }
  });

  it('stops all mic stream tracks cleanly if MediaRecorder creation throws', async () => {
    const stopTrack = vi.fn();

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: stopTrack }],
          getAudioTracks: () => [{ onended: null, stop: stopTrack }],
        })),
      },
    });
    const BrokenMediaRecorder = vi.fn(() => {
      throw new Error('Unsupported codec initialization');
    }) as unknown as { isTypeSupported: (t: string) => boolean };
    BrokenMediaRecorder.isTypeSupported = () => false;
    vi.stubGlobal('MediaRecorder', BrokenMediaRecorder);

    try {
      const engine = new VoiceAudioEngine();
      await expect(
        engine.startRecording({ deviceId: 'default', noiseSuppression: true }, vi.fn())
      ).rejects.toThrow('Unsupported codec initialization');
      expect(stopTrack).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ignores stale async synthesis response when stopSpeaking interrupts speakText mid-flight', async () => {
    let resolveSynth!: (val: unknown) => void;
    const synthPromise = new Promise((res) => {
      resolveSynth = res;
    });

    const updateState = vi.fn();
    vi.stubGlobal('window', {
      speechSynthesis: {
        getVoices: () => [],
        cancel: vi.fn(),
      },
      electronAPI: {
        voice: {
          synthesize: vi.fn(() => synthPromise),
          onSettingsChanged: vi.fn(),
          sendLipSync: vi.fn(),
        },
        chat: {
          updateState,
          updateSpeechAmplitude: vi.fn(),
        },
      },
    });

    try {
      useVoiceStore.setState({
        isSpeaking: false,
        speakingMessageId: null,
        speakingAmplitude: 0,
        diagnostics: [],
        error: null,
      });

      const speakTask = useVoiceStore.getState().speakText('Hello world', 'en', 'earth', 'msg-race-1');
      expect(useVoiceStore.getState().isSpeaking).toBe(true);

      // User stops / barges in while synthesize IPC is still resolving
      useVoiceStore.getState().stopSpeaking();
      expect(useVoiceStore.getState().isSpeaking).toBe(false);

      resolveSynth({
        audioBase64: Buffer.from('fake-wav').toString('base64'),
        mimeType: 'audio/wav',
        providerId: 'windows-sapi',
        language: 'en',
        frames: [],
        useBrowserSpeechFallback: true,
      });
      await speakTask;

      expect(useVoiceStore.getState().isSpeaking).toBe(false);
      expect(useVoiceStore.getState().speakingMessageId).toBeNull();
      expect(
        useVoiceStore.getState().diagnostics.some((d) => d.stage === 'tts_playback_done')
      ).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
