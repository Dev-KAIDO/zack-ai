/**
 * Preferences Store — Non-secret application, companion, character, and voice preferences.
 *
 * Kept strictly separate from `SecureStorage` (`zack-secrets`) per
 * Master Plan v3.0 (§15).
 *
 * @module main/storage/preferences-store
 */

import Store from 'electron-store';
import {
  DEFAULT_BUBBLE_DELAY_MS,
  DEFAULT_BUBBLE_DURATION_MS,
  DEFAULT_PATROL_RANGE,
  DEFAULT_PATROL_REST_MS,
  DEFAULT_PATROL_SPEED,
  DEFAULT_PET_SIZE,
  normalizePetSizePreset,
} from '../../shared/celestial/overlay-motion';
import {
  CHARACTER_CATALOG,
  DEFAULT_CHARACTER_ID,
  normalizeCharacterId,
  type CharacterId,
} from '../../shared/characters/catalog';
import type {
  CompanionStyle,
  InteractionMode,
  PetSettings,
  QualityTier,
  VoiceSettings,
} from '../../shared/types';

export const VALID_INTERACTION_MODES: ReadonlySet<string> = new Set<InteractionMode>([
  'normal',
  'focus',
  'playful',
  'quiet',
  'hidden',
]);

export const VALID_CHARACTER_IDS: ReadonlySet<string> = new Set<CharacterId>(
  CHARACTER_CATALOG.map((c) => c.id)
);

export const VALID_COMPANION_STYLES: ReadonlySet<string> = new Set<CompanionStyle>([
  'voxel',
  'glass',
  'soft',
]);

export const VALID_QUALITY_TIERS: ReadonlySet<string> = new Set<QualityTier>([
  'auto',
  'high',
  'balanced',
  'low',
]);

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_PET_SETTINGS: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
  activeCharacterId: DEFAULT_CHARACTER_ID,
  visualStyle: 'glass',
  qualityTier: 'auto',
  petSize: DEFAULT_PET_SIZE,
  autonomousMovement: true,
  patrolRange: DEFAULT_PATROL_RANGE,
  patrolSpeed: DEFAULT_PATROL_SPEED,
  patrolRestMs: DEFAULT_PATROL_REST_MS,
  bubbleDelayMs: DEFAULT_BUBBLE_DELAY_MS,
  bubbleDurationMs: DEFAULT_BUBBLE_DURATION_MS,
  proactiveEnabled: true,
  humorEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: '23:00',
  quietHoursEnd: '07:00',
};

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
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
  cloudTtsOptIn: false,
};

export interface PreferencesBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultPreferencesBackend(): PreferencesBackend {
  const store = new Store<{ pet: PetSettings; voice: VoiceSettings }>({
    name: 'zack-preferences',
    defaults: { pet: DEFAULT_PET_SETTINGS, voice: DEFAULT_VOICE_SETTINGS },
  });
  return {
    get: (key: string) => store.get(key),
    set: (key: string, value: unknown) => store.set(key, value),
  };
}

/**
 * Determine whether proactive reactions/humor are allowed right now based on
 * interaction mode, mute state, and quiet hours (Master Plan §4.1–4.2, §6).
 */
export function isProactiveBehaviorAllowed(
  settings: PetSettings,
  nowDate = new Date()
): boolean {
  if (!settings.visible || settings.muted || settings.proactiveEnabled === false) {
    return false;
  }
  if (settings.mode === 'focus' || settings.mode === 'quiet' || settings.mode === 'hidden') {
    return false;
  }
  if (settings.quietHoursEnabled && settings.quietHoursStart && settings.quietHoursEnd) {
    const curMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    const [sh, sm] = settings.quietHoursStart.split(':').map(Number);
    const [eh, em] = settings.quietHoursEnd.split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;

    if (startMin <= endMin) {
      if (curMin >= startMin && curMin < endMin) return false;
    } else {
      // Overnight quiet window (e.g. 23:00 -> 07:00)
      if (curMin >= startMin || curMin < endMin) return false;
    }
  }
  return true;
}

/**
 * Normalize and apply a partial `PetSettings` patch cleanly.
 */
export function mergePetSettings(current: PetSettings, patch: Partial<PetSettings>): PetSettings {
  const next: PetSettings = { ...current };

  if (typeof patch.muted === 'boolean') {
    next.muted = patch.muted;
  }
  if (typeof patch.reducedMotion === 'boolean') {
    next.reducedMotion = patch.reducedMotion;
  }
  if (typeof patch.activeCharacterId === 'string') {
    if ((patch.activeCharacterId as string) === 'zack') {
      next.activeCharacterId = normalizeCharacterId('zack');
    } else if (VALID_CHARACTER_IDS.has(patch.activeCharacterId)) {
      next.activeCharacterId = patch.activeCharacterId as CharacterId;
    }
  }
  if (typeof patch.visualStyle === 'string' && VALID_COMPANION_STYLES.has(patch.visualStyle)) {
    next.visualStyle = patch.visualStyle as CompanionStyle;
  }
  if (typeof patch.qualityTier === 'string' && VALID_QUALITY_TIERS.has(patch.qualityTier)) {
    next.qualityTier = patch.qualityTier as QualityTier;
  }
  if (
    patch.petSize === 'xs' ||
    patch.petSize === 'small' ||
    patch.petSize === 'medium' ||
    patch.petSize === 'large'
  ) {
    next.petSize = normalizePetSizePreset(patch.petSize);
  }
  if (typeof patch.autonomousMovement === 'boolean') {
    next.autonomousMovement = patch.autonomousMovement;
  }
  if (patch.patrolRange === 'anchored' || patch.patrolRange === 'balanced' || patch.patrolRange === 'wide') {
    next.patrolRange = patch.patrolRange;
  }
  if (patch.patrolSpeed === 'slow' || patch.patrolSpeed === 'normal' || patch.patrolSpeed === 'lively') {
    next.patrolSpeed = patch.patrolSpeed;
  }
  if (typeof patch.patrolRestMs === 'number' && Number.isFinite(patch.patrolRestMs)) {
    next.patrolRestMs = Math.min(30_000, Math.max(3000, Math.round(patch.patrolRestMs)));
  }
  if (typeof patch.bubbleDelayMs === 'number' && Number.isFinite(patch.bubbleDelayMs)) {
    next.bubbleDelayMs = Math.min(3000, Math.max(0, Math.round(patch.bubbleDelayMs)));
  }
  if (typeof patch.bubbleDurationMs === 'number' && Number.isFinite(patch.bubbleDurationMs)) {
    next.bubbleDurationMs = Math.min(10_000, Math.max(2000, Math.round(patch.bubbleDurationMs)));
  }
  if (typeof patch.proactiveEnabled === 'boolean') {
    next.proactiveEnabled = patch.proactiveEnabled;
  }
  if (typeof patch.humorEnabled === 'boolean') {
    next.humorEnabled = patch.humorEnabled;
  }
  if (typeof patch.quietHoursEnabled === 'boolean') {
    next.quietHoursEnabled = patch.quietHoursEnabled;
  }
  if (typeof patch.quietHoursStart === 'string' && HHMM_RE.test(patch.quietHoursStart)) {
    next.quietHoursStart = patch.quietHoursStart;
  }
  if (typeof patch.quietHoursEnd === 'string' && HHMM_RE.test(patch.quietHoursEnd)) {
    next.quietHoursEnd = patch.quietHoursEnd;
  }

  if (
    patch.position &&
    typeof patch.position.x === 'number' &&
    typeof patch.position.y === 'number' &&
    Number.isFinite(patch.position.x) &&
    Number.isFinite(patch.position.y)
  ) {
    next.position = {
      x: Math.round(patch.position.x),
      y: Math.round(patch.position.y),
    };
  } else if (patch.position === undefined && 'position' in patch) {
    delete next.position;
  }

  if (typeof patch.mode === 'string' && VALID_INTERACTION_MODES.has(patch.mode)) {
    next.mode = patch.mode;
    if (patch.mode === 'hidden') {
      next.visible = false;
    } else if (patch.visible === undefined) {
      next.visible = true;
    }
  }

  if (typeof patch.visible === 'boolean') {
    next.visible = patch.visible;
    if (patch.visible && next.mode === 'hidden') {
      next.mode = 'normal';
    } else if (!patch.visible && patch.mode === undefined) {
      next.mode = 'hidden';
    }
  }

  return next;
}

/**
 * Normalize and apply a partial `VoiceSettings` patch cleanly.
 */
export function mergeVoiceSettings(
  current: VoiceSettings,
  patch: Partial<VoiceSettings>
): VoiceSettings {
  const next: VoiceSettings = { ...current };

  if (typeof patch.sttProviderId === 'string' && patch.sttProviderId.trim()) {
    next.sttProviderId = patch.sttProviderId.trim();
  }
  if (typeof patch.ttsProviderId === 'string' && patch.ttsProviderId.trim()) {
    next.ttsProviderId = patch.ttsProviderId.trim();
  }
  if (typeof patch.voiceId === 'string') {
    next.voiceId = patch.voiceId;
  }
  if (typeof patch.speed === 'number' && Number.isFinite(patch.speed)) {
    next.speed = Math.min(Math.max(Number(patch.speed.toFixed(2)), 0.7), 1.5);
  }
  if (typeof patch.volume === 'number' && Number.isFinite(patch.volume)) {
    next.volume = Math.min(Math.max(Number(patch.volume.toFixed(2)), 0), 1);
  }
  if (typeof patch.autoSpeak === 'boolean') next.autoSpeak = patch.autoSpeak;
  if (typeof patch.pushToTalk === 'boolean') next.pushToTalk = patch.pushToTalk;
  if (typeof patch.bargeIn === 'boolean') next.bargeIn = patch.bargeIn;
  if (typeof patch.noiseSuppression === 'boolean') next.noiseSuppression = patch.noiseSuppression;
  if (typeof patch.inputDeviceId === 'string' && patch.inputDeviceId.trim()) {
    next.inputDeviceId = patch.inputDeviceId.trim();
  }
  if (typeof patch.outputDeviceId === 'string' && patch.outputDeviceId.trim()) {
    next.outputDeviceId = patch.outputDeviceId.trim();
  }
  if (typeof patch.cloudTtsOptIn === 'boolean') {
    next.cloudTtsOptIn = patch.cloudTtsOptIn;
  }
  if (patch.characterVoices && typeof patch.characterVoices === 'object') {
    const mergedMap = { ...(current.characterVoices ?? {}) };
    for (const [charKey, entry] of Object.entries(patch.characterVoices)) {
      if (!VALID_CHARACTER_IDS.has(charKey) || !entry || typeof entry !== 'object') continue;
      const typedKey = charKey as CharacterId;
      const prev = mergedMap[typedKey] ?? {};
      mergedMap[typedKey] = {
        ...prev,
        ...(typeof entry.providerPreference === 'string'
          ? { providerPreference: entry.providerPreference.trim() || undefined }
          : {}),
        ...(typeof entry.voiceIdAr === 'string' ? { voiceIdAr: entry.voiceIdAr } : {}),
        ...(typeof entry.voiceIdEn === 'string' ? { voiceIdEn: entry.voiceIdEn } : {}),
        ...(typeof entry.rateMultiplier === 'number' && Number.isFinite(entry.rateMultiplier)
          ? { rateMultiplier: Math.min(Math.max(Number(entry.rateMultiplier.toFixed(2)), 0.7), 1.4) }
          : {}),
        ...(typeof entry.pitch === 'number' && Number.isFinite(entry.pitch)
          ? { pitch: Math.min(Math.max(Number(entry.pitch.toFixed(2)), 0.7), 1.4) }
          : {}),
      };
    }
    next.characterVoices = mergedMap;
  }

  return next;
}

/**
 * Persists companion, character, and voice preferences separately from secrets.
 */
export class PreferencesStore {
  private readonly backend: PreferencesBackend;

  constructor(backend?: PreferencesBackend) {
    this.backend = backend ?? createDefaultPreferencesBackend();
  }

  getPetSettings(): PetSettings {
    const raw = this.backend.get('pet') as Partial<PetSettings> | undefined;
    return mergePetSettings(DEFAULT_PET_SETTINGS, raw ?? {});
  }

  updatePetSettings(patch: Partial<PetSettings>): PetSettings {
    const current = this.getPetSettings();
    const updated = mergePetSettings(current, patch);
    this.backend.set('pet', updated);
    return updated;
  }

  getVoiceSettings(): VoiceSettings {
    const raw = this.backend.get('voice') as Partial<VoiceSettings> | undefined;
    return mergeVoiceSettings(DEFAULT_VOICE_SETTINGS, raw ?? {});
  }

  updateVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
    const current = this.getVoiceSettings();
    const updated = mergeVoiceSettings(current, patch);
    this.backend.set('voice', updated);
    return updated;
  }
}
