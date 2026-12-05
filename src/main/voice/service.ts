/**
 * Voice Service — Manages STT/TTS providers, VoiceSettings persistence,
 * and audio transcription/synthesis requests in the Main Process.
 *
 * @module main/voice/service
 */

import log from 'electron-log';
import {
  getCharacterProfile,
  normalizeCharacterId,
  type CharacterId,
  type CelestialCharacterDefinition,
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
import type { SecureStorage } from '../providers/secure-storage';
import type { PermissionPolicyService } from '../security/permission-policy';
import type { PreferencesStore } from '../storage/preferences-store';
import { GeminiSTTProvider } from './stt-gemini';
import { OpenAINeuralTTSProvider } from './tts-openai-optional';
import { BrowserSpeechTTSProvider, WindowsSapiTTSProvider } from './tts-windows';
import type { STTProvider, TTSProvider } from './types';

export interface ResolvedVoiceSynthesisPlan {
  charId: CharacterId;
  providerId: string;
  providerResolutionSource:
    | 'explicit-request'
    | 'character-override'
    | 'global-explicit'
    | 'character-default'
    | 'system-default';
  targetLang: 'ar' | 'en';
  resolvedVoiceId?: string;
  effectiveSpeed: number;
  effectivePitch: number;
}

/**
 * Resolve TTS provider, voice ID, speed, and pitch deterministically:
 * Provider precedence:
 *  1. Explicit `req.providerId` (when concrete and not `'auto'`)
 *  2. User per-character override (`characterVoices[charId].providerPreference`)
 *  3. Explicit user global TTS choice (when not `'auto'` and not the legacy default `'windows-sapi'`)
 *  4. Character catalog default (`charProfile.voice.providerPreference`)
 *  5. Global default (`settings.ttsProviderId` or `'windows-sapi'`)
 *
 * Voice ID precedence (per locale):
 *  1. Explicit `req.voiceId`
 *  2. User per-character locale override (`voiceIdAr` / `voiceIdEn`)
 *  3. Character catalog locale default
 *  4. Global `settings.voiceId`
 */
export function resolveVoiceSynthesisPlan(
  req: VoiceSynthesisRequest,
  settings: VoiceSettings,
  activeCharacterId?: CharacterId,
  profileResolver: (id?: string) => CelestialCharacterDefinition = getCharacterProfile
): ResolvedVoiceSynthesisPlan {
  const charId = normalizeCharacterId(req.characterId ?? activeCharacterId);
  const charProfile = profileResolver(charId);
  const charOverride = settings.characterVoices?.[charId];

  const reqProv = req.providerId && req.providerId !== 'auto' ? req.providerId : undefined;
  const charUserProv =
    charOverride?.providerPreference && charOverride.providerPreference !== 'auto'
      ? charOverride.providerPreference
      : undefined;
  const globalProv =
    settings.ttsProviderId && settings.ttsProviderId !== 'auto' ? settings.ttsProviderId : undefined;

  let providerId: string;
  let providerResolutionSource: ResolvedVoiceSynthesisPlan['providerResolutionSource'];

  if (reqProv) {
    providerId = reqProv;
    providerResolutionSource = 'explicit-request';
  } else if (charUserProv) {
    providerId = charUserProv;
    providerResolutionSource = 'character-override';
  } else if (globalProv && globalProv !== 'windows-sapi') {
    providerId = globalProv;
    providerResolutionSource = 'global-explicit';
  } else if (charProfile.voice.providerPreference) {
    providerId = charProfile.voice.providerPreference;
    providerResolutionSource = 'character-default';
  } else {
    providerId = globalProv ?? 'windows-sapi';
    providerResolutionSource = 'system-default';
  }

  const rateMult = charOverride?.rateMultiplier ?? charProfile.voice.rateMultiplier ?? 1.0;
  const baseSpeed = req.speed ?? settings.speed;
  const effectiveSpeed = Math.min(Math.max(Number((baseSpeed * rateMult).toFixed(2)), 0.7), 1.5);
  const effectivePitch = req.pitch ?? charOverride?.pitch ?? charProfile.voice.pitch ?? 1.0;

  const targetLang = req.language ?? charProfile.voice.preferredLocale ?? 'ar';
  const localeOverrideVoice =
    targetLang === 'en'
      ? charOverride?.voiceIdEn ?? charProfile.voice.voiceIdEn
      : charOverride?.voiceIdAr ?? charProfile.voice.voiceIdAr;

  const resolvedVoiceId = req.voiceId ?? (localeOverrideVoice || settings.voiceId || undefined);

  return {
    charId,
    providerId,
    providerResolutionSource,
    targetLang,
    resolvedVoiceId,
    effectiveSpeed,
    effectivePitch,
  };
}

export class VoiceService {
  private readonly sttProviders = new Map<string, STTProvider>();
  private readonly ttsProviders = new Map<string, TTSProvider>();
  private readonly preferences: PreferencesStore;
  private readonly permissions: PermissionPolicyService;

  constructor(deps: {
    providerRegistry: ProviderRegistry;
    preferences: PreferencesStore;
    permissions: PermissionPolicyService;
    secretStorage?: SecureStorage;
  }) {
    this.preferences = deps.preferences;
    this.permissions = deps.permissions;

    this.registerSTT(new GeminiSTTProvider(deps.providerRegistry));
    this.registerTTS(new WindowsSapiTTSProvider());
    this.registerTTS(new BrowserSpeechTTSProvider());
    this.registerTTS(new OpenAINeuralTTSProvider(deps.secretStorage));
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
        requiresKey: p.isCloud,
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
      log.warn(`[Voice] STT provider missing: ${providerId}`);
      throw new Error(`مزود تحويل الصوت إلى نص "${providerId}" غير موجود.`);
    }

    try {
      const result = await provider.transcribe(req);
      this.permissions.logAudit({
        category: 'tool',
        action: 'voice_transcribe',
        riskLevel: 'low',
        outcome: 'success',
        detail: `Transcribed audio via ${provider.id} (${provider.isCloud ? 'cloud' : 'local'})`,
      });
      log.info(
        `[Voice] STT ok provider=${provider.id} mime=${req.mimeType} chars=${result.text.length}`
      );
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.warn(`[Voice] STT failed provider=${provider.id} mime=${req.mimeType}: ${msg}`);
      throw err;
    }
  }

  async synthesize(req: VoiceSynthesisRequest): Promise<VoiceSynthesisResult> {
    const settings = this.getSettings();
    const petSettings = this.preferences.getPetSettings();
    const plan = resolveVoiceSynthesisPlan(req, settings, petSettings.activeCharacterId);
    const provider = this.ttsProviders.get(plan.providerId) ?? this.ttsProviders.get('browser-speech');

    if (!provider) {
      log.info(
        `[Voice] TTS resolved=browser-speech(unavailable) char=${plan.charId} lang=${plan.targetLang}`
      );
      return {
        providerId: 'browser-speech',
        mimeType: 'audio/speech-synthesis',
        useBrowserSpeechFallback: true,
        frames: [],
        syncStrategy: 'speech-boundary-approx',
        resolvedVoiceId: plan.resolvedVoiceId,
        effectiveSpeed: plan.effectiveSpeed,
        effectivePitch: plan.effectivePitch,
        diagnosticReason: `provider-unavailable:${plan.providerId}`,
      };
    }

    // Never silently upload user response text to a cloud TTS provider without explicit user opt-in
    if (provider.isCloud && settings.cloudTtsOptIn !== true) {
      log.warn(
        `[Voice] Blocked cloud TTS provider=${provider.id} without explicit cloudTtsOptIn; falling back locally`
      );
      return {
        providerId: 'browser-speech',
        mimeType: 'audio/speech-synthesis',
        useBrowserSpeechFallback: true,
        frames: [],
        syncStrategy: 'speech-boundary-approx',
        resolvedVoiceId: plan.resolvedVoiceId,
        effectiveSpeed: plan.effectiveSpeed,
        effectivePitch: plan.effectivePitch,
        diagnosticReason: `cloud-tts-opt-in-required:${provider.id}`,
      };
    }

    try {
      const result = await provider.synthesize({
        ...req,
        characterId: plan.charId,
        language: plan.targetLang,
        voiceId: plan.resolvedVoiceId,
        speed: plan.effectiveSpeed,
        pitch: plan.effectivePitch,
      });

      const resolvedResult: VoiceSynthesisResult = {
        ...result,
        resolvedVoiceId: result.resolvedVoiceId ?? plan.resolvedVoiceId,
        effectiveSpeed: result.effectiveSpeed ?? plan.effectiveSpeed,
        effectivePitch: result.effectivePitch ?? plan.effectivePitch,
        diagnosticReason:
          result.diagnosticReason ??
          (result.voiceLocaleMissing
            ? `locale-missing-${result.voiceLocaleMissing}:${plan.providerResolutionSource}`
            : plan.providerResolutionSource),
      };

      log.info(
        `[Voice] TTS char=${plan.charId} provider=${resolvedResult.providerId} source=${plan.providerResolutionSource} lang=${plan.targetLang} fallback=${Boolean(resolvedResult.useBrowserSpeechFallback)} reason=${resolvedResult.diagnosticReason}`
      );
      return resolvedResult;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.warn(
        `[Voice] TTS provider failed char=${plan.charId} provider=${provider.id} (${msg}); falling back to browser-speech`
      );
      return {
        providerId: 'browser-speech',
        mimeType: 'audio/speech-synthesis',
        useBrowserSpeechFallback: true,
        frames: [],
        syncStrategy: 'speech-boundary-approx',
        resolvedVoiceId: plan.resolvedVoiceId,
        effectiveSpeed: plan.effectiveSpeed,
        effectivePitch: plan.effectivePitch,
        diagnosticReason: `provider-error-fallback:${provider.id}`,
      };
    }
  }
}
