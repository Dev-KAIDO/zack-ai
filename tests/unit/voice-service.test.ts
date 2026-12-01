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
import { VoiceService } from '../../src/main/voice/service';
import { GeminiSTTProvider } from '../../src/main/voice/stt-gemini';
import { computeWavLipSyncFrames } from '../../src/main/voice/tts-windows';
import { resolveSpeechTelemetrySample } from '../../src/shared/celestial/speech-telemetry';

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
});
