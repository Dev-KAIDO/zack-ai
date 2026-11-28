import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  buildCharacterSystemPrompt,
  CHARACTER_CATALOG,
  getCharacterProfile,
} from '../../src/shared/characters/catalog';
import {
  DEFAULT_PET_SETTINGS,
  isProactiveBehaviorAllowed,
  mergePetSettings,
} from '../../src/main/storage/preferences-store';

describe('Solar System Character Catalog & Proactive Policy', () => {
  it('defines Zack, Sun, Moon, Earth, and Mars with accurate celestial classifications', () => {
    const ids = CHARACTER_CATALOG.map((c) => c.id);
    expect(ids).toEqual(['zack', 'sun', 'moon', 'earth', 'mars']);

    expect(getCharacterProfile('sun').classification).toBe('star');
    expect(getCharacterProfile('moon').classification).toBe('moon');
    expect(getCharacterProfile('earth').classification).toBe('planet');
    expect(getCharacterProfile('mars').classification).toBe('planet');
    expect(getCharacterProfile('unknown').id).toBe('zack');

    for (const c of CHARACTER_CATALOG) {
      expect(c.greetingAr.length).toBeGreaterThan(5);
      expect(c.greetingEn.length).toBeGreaterThan(5);
    }
  });

  it('builds honest character prompts respecting humor setting', () => {
    const withHumor = buildCharacterSystemPrompt('zack', { allowHumor: true });
    const focused = buildCharacterSystemPrompt('moon', { allowHumor: false });

    expect(withHumor).toContain('لا تتظاهر بأنك إنسان');
    expect(focused).toContain('تجنب النكات');
    expect(focused).not.toContain('دعابة لطيفة');
  });

  it('enforces focus/quiet modes, mute, and overnight quiet hours for proactive behavior', () => {
    expect(isProactiveBehaviorAllowed(DEFAULT_PET_SETTINGS)).toBe(true);
    expect(isProactiveBehaviorAllowed({ ...DEFAULT_PET_SETTINGS, mode: 'focus' })).toBe(false);
    expect(isProactiveBehaviorAllowed({ ...DEFAULT_PET_SETTINGS, mode: 'quiet' })).toBe(false);
    expect(isProactiveBehaviorAllowed({ ...DEFAULT_PET_SETTINGS, muted: true })).toBe(false);
    expect(isProactiveBehaviorAllowed({ ...DEFAULT_PET_SETTINGS, proactiveEnabled: false })).toBe(
      false
    );

    const quietCfg = mergePetSettings(DEFAULT_PET_SETTINGS, {
      quietHoursEnabled: true,
      quietHoursStart: '23:00',
      quietHoursEnd: '07:00',
    });

    const atMidnight = new Date('2026-11-28T00:30:00');
    const atNoon = new Date('2026-11-28T12:30:00');
    expect(isProactiveBehaviorAllowed(quietCfg, atMidnight)).toBe(false);
    expect(isProactiveBehaviorAllowed(quietCfg, atNoon)).toBe(true);
  });
});
