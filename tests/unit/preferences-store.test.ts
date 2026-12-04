import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  DEFAULT_PET_SETTINGS,
  mergePetSettings,
  PreferencesStore,
  type PreferencesBackend,
} from '../../src/main/storage/preferences-store';
import type { InteractionMode } from '../../src/shared/types';

function createMemoryBackend(): PreferencesBackend {
  const map = new Map<string, unknown>();
  return {
    get: (k) => map.get(k),
    set: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('PreferencesStore & mergePetSettings', () => {
  it('syncs visibility and hidden mode consistently', () => {
    const store = new PreferencesStore(createMemoryBackend());
    expect(store.getPetSettings()).toEqual(DEFAULT_PET_SETTINGS);

    const hidden = store.updatePetSettings({ mode: 'hidden' });
    expect(hidden.visible).toBe(false);
    expect(hidden.mode).toBe('hidden');

    const shown = store.updatePetSettings({ visible: true });
    expect(shown.visible).toBe(true);
    expect(shown.mode).toBe('normal');

    const hiddenViaToggle = store.updatePetSettings({ visible: false });
    expect(hiddenViaToggle.visible).toBe(false);
    expect(hiddenViaToggle.mode).toBe('hidden');
  });

  it('rejects invalid interaction modes and non-finite positions', () => {
    const next = mergePetSettings(DEFAULT_PET_SETTINGS, {
      mode: 'invalid-mode' as InteractionMode,
      position: { x: Number.NaN, y: 120 },
    });

    expect(next.mode).toBe('normal');
    expect(next.position).toBeUndefined();
  });

  it('persists rounded position and boolean toggles', () => {
    const store = new PreferencesStore(createMemoryBackend());
    const updated = store.updatePetSettings({
      mode: 'focus',
      muted: true,
      reducedMotion: true,
      position: { x: 100.6, y: 200.2 },
    });

    expect(updated).toEqual({
      ...DEFAULT_PET_SETTINGS,
      visible: true,
      mode: 'focus',
      muted: true,
      reducedMotion: true,
      position: { x: 101, y: 200 },
    });
  });

  it('validates and clamps Phase 3 petSize, autonomousMovement, and bubble timing preferences', () => {
    const updated = mergePetSettings(DEFAULT_PET_SETTINGS, {
      petSize: 'large',
      autonomousMovement: false,
      bubbleDelayMs: -100,
      bubbleDurationMs: 99_000,
    });
    expect(updated.petSize).toBe('large');
    expect(updated.autonomousMovement).toBe(false);
    expect(updated.bubbleDelayMs).toBe(0);
    expect(updated.bubbleDurationMs).toBe(10_000);
  });
});
