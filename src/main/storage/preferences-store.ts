/**
 * Preferences Store — Non-secret application & companion preferences.
 *
 * Kept strictly separate from `SecureStorage` (`zack-secrets`) per
 * Master Plan v3.0 (§15).
 *
 * @module main/storage/preferences-store
 */

import Store from 'electron-store';
import type { InteractionMode, PetSettings } from '../../shared/types';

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

export interface PreferencesBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultPreferencesBackend(): PreferencesBackend {
  const store = new Store<{ pet: PetSettings }>({
    name: 'zack-preferences',
    defaults: { pet: DEFAULT_PET_SETTINGS },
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
 * Persists companion preferences (mode, visibility, mute, reduced motion, position).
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
}
