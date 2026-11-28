/**
 * Preferences Store — Non-secret application, companion, and voice preferences.
 *
 * Kept strictly separate from `SecureStorage` (`zack-secrets`) per
 * Master Plan v3.0 (§15).
 *
 * @module main/storage/preferences-store
 */

import Store from 'electron-store';
import type { InteractionMode, PetSettings, VoiceSettings } from '../../shared/types';

export const VALID_INTERACTION_MODES: ReadonlySet<string> = new Set<InteractionMode>([
  'normal',
  'focus',
  'playful',
  'quiet',
  'hidden',
]);

export const DEFAULT_PET_SETTINGS: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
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

  return next;
}

/**
 * Persists companion and voice preferences separately from secrets.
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
