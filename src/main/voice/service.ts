/**
 * Voice Service — Manages STT/TTS providers, VoiceSettings persistence,
 * and audio transcription/synthesis requests in the Main Process.
 *
 * @module main/voice/service
 */

import {
  getCharacterProfile,
  normalizeCharacterId,
} from '../../shared/characters/catalog';
import type {
  STTProviderInfo,
  TTSProviderInfo,
  VoiceProfileInfo,
  VoiceSettings,
  VoiceSynthesisRequest,
  VoiceSynthesisResult,
  VoiceTranscriptionRequest,
  VoiceTranscriptionResult,
} from '../../shared/types';
import type { ProviderRegistry } from '../providers/registry';
import type { PermissionPolicyService } from '../security/permission-policy';
import type { PreferencesStore } from '../storage/preferences-store';
import { GeminiSTTProvider } from './stt-gemini';
import { BrowserSpeechTTSProvider, WindowsSapiTTSProvider } from './tts-windows';
import type { STTProvider, TTSProvider } from './types';

export class VoiceService {
  private readonly sttProviders = new Map<string, STTProvider>();
  private readonly ttsProviders = new Map<string, TTSProvider>();
  private readonly preferences: PreferencesStore;
  private readonly permissions: PermissionPolicyService;

  constructor(deps: {
    providerRegistry: ProviderRegistry;
    preferences: PreferencesStore;
    permissions: PermissionPolicyService;
  }) {
    this.preferences = deps.preferences;
    this.permissions = deps.permissions;

    this.registerSTT(new GeminiSTTProvider(deps.providerRegistry));
    this.registerTTS(new WindowsSapiTTSProvider());
    this.registerTTS(new BrowserSpeechTTSProvider());
  }

  registerSTT(provider: STTProvider): void {
    this.sttProviders.set(provider.id, provider);
  }

  registerTTS(provider: TTSProvider): void {
    this.ttsProviders.set(provider.id, provider);
  }

  getSettings(): VoiceSettings {
    return this.preferences.getVoiceSettings();
  }

  updateSettings(patch: Partial<VoiceSettings>): VoiceSettings {
    return this.preferences.updateVoiceSettings(patch);
  }

  async listProviders(): Promise<{ stt: STTProviderInfo[]; tts: TTSProviderInfo[] }> {
    const stt: STTProviderInfo[] = [];
    for (const p of this.sttProviders.values()) {
      stt.push({
        id: p.id,
        name: p.name,
        isCloud: p.isCloud,
        isAvailable: await p.isAvailable(),
        requiresKey: p.requiresKey,
        description: p.description,
      });
    }

    const tts: TTSProviderInfo[] = [];
    for (const p of this.ttsProviders.values()) {
      tts.push({
        id: p.id,
        name: p.name,
        isCloud: p.isCloud,
        isAvailable: await p.isAvailable(),
        description: p.description,
      });
    }

    return { stt, tts };
  }

  async listVoices(): Promise<VoiceProfileInfo[]> {
    const all: VoiceProfileInfo[] = [];
    for (const p of this.ttsProviders.values()) {
      const voices = await p.listVoices();
      all.push(...voices);
    }
    return all;
  }

  async transcribe(req: VoiceTranscriptionRequest): Promise<VoiceTranscriptionResult> {
    const settings = this.getSettings();
    const providerId = req.providerId || settings.sttProviderId;
    const provider = this.sttProviders.get(providerId);

    if (!provider) {
      throw new Error(`مزود تحويل الصوت إلى نص "${providerId}" غير موجود.`);
    }

    const result = await provider.transcribe(req);
    this.permissions.logAudit({
      category: 'tool',
      action: 'voice_transcribe',
      riskLevel: 'low',
      outcome: 'success',
      detail: `Transcribed audio via ${provider.id} (${provider.isCloud ? 'cloud' : 'local'})`,
    });
    return result;
  }

  async synthesize(req: VoiceSynthesisRequest): Promise<VoiceSynthesisResult> {
    const settings = this.getSettings();
    const petSettings = this.preferences.getPetSettings();
    const charId = normalizeCharacterId(req.characterId ?? petSettings.activeCharacterId);
    const charProfile = getCharacterProfile(charId);
    const charOverride = settings.characterVoices?.[charId];

    const providerId = req.providerId || charProfile.voice.providerPreference || settings.ttsProviderId;
    const provider = this.ttsProviders.get(providerId) ?? this.ttsProviders.get('browser-speech');

    const rateMult = charOverride?.rateMultiplier ?? charProfile.voice.rateMultiplier ?? 1.0;
    const baseSpeed = req.speed ?? settings.speed;
    const effectiveSpeed = Math.min(Math.max(Number((baseSpeed * rateMult).toFixed(2)), 0.7), 1.5);
    const effectivePitch =
      req.pitch ?? charOverride?.pitch ?? charProfile.voice.pitch ?? 1.0;

    const targetLang = req.language ?? charProfile.voice.preferredLocale ?? 'ar';
    const localeOverrideVoice =
      targetLang === 'en'
        ? charOverride?.voiceIdEn ?? charProfile.voice.voiceIdEn
        : charOverride?.voiceIdAr ?? charProfile.voice.voiceIdAr;

    const resolvedVoiceId = req.voiceId ?? (localeOverrideVoice || settings.voiceId || undefined);

    if (!provider) {
      return {
        providerId: 'browser-speech',
        mimeType: 'audio/speech-synthesis',
        useBrowserSpeechFallback: true,
        frames: [],
        syncStrategy: 'speech-boundary-approx',
        resolvedVoiceId,
        effectiveSpeed,
        effectivePitch,
      };
    }

    const result = await provider.synthesize({
      ...req,
      characterId: charId,
      language: targetLang,
      voiceId: resolvedVoiceId,
      speed: effectiveSpeed,
      pitch: effectivePitch,
    });

    return {
      ...result,
      resolvedVoiceId: result.resolvedVoiceId ?? resolvedVoiceId,
      effectiveSpeed: result.effectiveSpeed ?? effectiveSpeed,
      effectivePitch: result.effectivePitch ?? effectivePitch,
    };
  }
}
