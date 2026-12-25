import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  buildCharacterSystemPrompt,
  CHARACTER_CATALOG,
  getCharacterProfile,
  normalizeCharacterId,
  validateCelestialDefinition,
  type CelestialCharacterDefinition,
} from '../../src/shared/characters/catalog';
import {
  evaluateCompanionBehavior,
  resolveAnimationForEmotion,
} from '../../src/shared/celestial';
import {
  DEFAULT_PET_SETTINGS,
  isProactiveBehaviorAllowed,
  mergePetSettings,
} from '../../src/main/storage/preferences-store';

describe('Solar System Celestial Catalog & Option A Brand Migration', () => {
  it('defines all 10 celestial companions with complete specs and Mars ring distinction (AUD-014)', () => {
    const ids = CHARACTER_CATALOG.map((c) => c.id);
    expect(ids).toEqual([
      'sun',
      'mercury',
      'venus',
      'moon',
      'earth',
      'mars',
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
    ]);

    expect(getCharacterProfile('sun').category).toBe('star');
    expect(getCharacterProfile('mercury').category).toBe('planet');
    expect(getCharacterProfile('venus').category).toBe('planet');
    expect(getCharacterProfile('moon').category).toBe('moon');
    expect(getCharacterProfile('earth').category).toBe('planet');
    expect(getCharacterProfile('mars').category).toBe('planet');
    expect(getCharacterProfile('jupiter').category).toBe('planet');
    expect(getCharacterProfile('saturn').category).toBe('planet');
    expect(getCharacterProfile('uranus').category).toBe('planet');
    expect(getCharacterProfile('neptune').category).toBe('planet');

    // Truthful planetary rings vs stylized Mars orbital accent distinction
    expect(getCharacterProfile('saturn').visual.hasRing).toBe(true);
    expect(getCharacterProfile('saturn').visual.rings?.innerRadius).toBeGreaterThan(1.1);
    expect(getCharacterProfile('uranus').visual.hasRing).toBe(true);
    expect(getCharacterProfile('mars').visual.hasRing).toBe(false);
    expect(getCharacterProfile('mars').visual.orbitalAccent?.labelEn).toMatch(/stylized/i);

    // Option A brand migration: legacy 'zack' and unknown IDs normalize cleanly to 'earth'
    expect(normalizeCharacterId('zack')).toBe('earth');
    expect(getCharacterProfile('zack').id).toBe('earth');
    expect(getCharacterProfile('unknown').id).toBe('earth');

    for (const c of CHARACTER_CATALOG) {
      expect(validateCelestialDefinition(c)).toBe(true);
      expect(c.greetingAr.length).toBeGreaterThan(5);
      expect(c.greetingEn.length).toBeGreaterThan(5);
      expect(c.visual.eyes.irisColor).toMatch(/^#/);
      expect(c.emotionVisuals.speaking).toBeDefined();
      expect(c.emotionVisuals.concerned).toBeDefined();
    }

    // Extensibility contract check: additional dwarf/outer planet validates cleanly as catalog data
    const sampleExtensibleBody: CelestialCharacterDefinition = {
      ...getCharacterProfile('neptune'),
      id: 'neptune',
      localizedName: { ar: 'أورانوس', en: 'Uranus' },
      visual: {
        ...getCharacterProfile('neptune').visual,
        textureSet: 'uranus',
        rings: {
          innerRadius: 1.35,
          outerRadius: 1.75,
          color: '#7da5d9',
          opacity: 0.35,
          tiltRad: 0.49,
        },
      },
    };
    expect(validateCelestialDefinition(sampleExtensibleBody)).toBe(true);
  });

  it('builds distinct localized AR and EN character prompts respecting humor setting (AUD-010)', () => {
    const arWithHumor = buildCharacterSystemPrompt('earth', { allowHumor: true, language: 'ar' });
    const arFocused = buildCharacterSystemPrompt('moon', { allowHumor: false, language: 'ar' });
    const enEarth = buildCharacterSystemPrompt('earth', { allowHumor: true, language: 'en' });
    const enMars = buildCharacterSystemPrompt('mars', { allowHumor: false, language: 'en' });
    const enSaturn = buildCharacterSystemPrompt('saturn', { allowHumor: false, language: 'en' });
    const arNeptune = buildCharacterSystemPrompt('neptune', { allowHumor: true, language: 'ar' });

    expect(arWithHumor).toContain('لا تتظاهر بأنك إنسان');
    expect(arWithHumor).toContain('دعابة لطيفة');
    expect(arFocused).toContain('تجنب النكات');
    expect(arFocused).not.toContain('دعابة لطيفة');
    expect(arNeptune).toContain('نبتون');

    expect(enEarth).toContain('You are Earth');
    expect(enEarth).toContain('grounded humor');
    expect(enMars).toContain('You are Mars');
    expect(enMars).toContain('avoid unrequested jokes');
    expect(enSaturn).toContain('You are Saturn');
  });

  it('separates emotion, animation, and opt-in behavior policies cleanly (§8)', () => {
    const appOpenNormal = evaluateCompanionBehavior({
      event: 'app-opened',
      settings: DEFAULT_PET_SETTINGS,
      language: 'en',
    });
    expect(appOpenNormal.emotion).toBe('happy');
    expect(appOpenNormal.animation).toBe('celebrate-gleam');
    expect(appOpenNormal.shouldShowBubble).toBe(true);
    expect(appOpenNormal.bubbleText).toContain('Earth');

    const studyFocus = evaluateCompanionBehavior({
      event: 'study-started',
      settings: { ...DEFAULT_PET_SETTINGS, mode: 'focus' },
      language: 'ar',
    });
    expect(studyFocus.emotion).toBe('focused');
    expect(studyFocus.animation).toBe('drift');
    expect(studyFocus.shouldShowBubble).toBe(false);

    expect(resolveAnimationForEmotion('celebrating', true)).toBe('rest');
    expect(resolveAnimationForEmotion('speaking', false)).toBe('speak-pulse');
  });

  it('migrates legacy activeCharacterId=zack, validates visualStyle and qualityTier, and enforces quiet hours', () => {
    expect(DEFAULT_PET_SETTINGS.activeCharacterId).toBe('earth');
    expect(DEFAULT_PET_SETTINGS.visualStyle).toBe('glass');
    expect(DEFAULT_PET_SETTINGS.qualityTier).toBe('auto');

    const migrated = mergePetSettings(DEFAULT_PET_SETTINGS, {
      activeCharacterId: 'zack' as unknown as 'earth',
      visualStyle: 'voxel',
      qualityTier: 'high',
    });
    expect(migrated.activeCharacterId).toBe('earth');
    expect(migrated.visualStyle).toBe('voxel');
    expect(migrated.qualityTier).toBe('high');

    const badStyle = mergePetSettings(migrated, {
      visualStyle: 'invalid' as unknown as 'glass',
    });
    expect(badStyle.visualStyle).toBe('voxel');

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
