import { describe, expect, it } from 'vitest';
import ar from '../../src/renderer/i18n/locales/ar';
import en from '../../src/renderer/i18n/locales/en';

function collectKeyPaths(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) {
      keys.push(`${path}[len=${value.length}]`);
    } else if (value !== null && typeof value === 'object') {
      keys.push(...collectKeyPaths(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('i18n locales parity & privacy copy truthfulness (ar / en)', () => {
  it('has identical translation key paths and array lengths in ar and en', () => {
    const arKeys = collectKeyPaths(ar as unknown as Record<string, unknown>);
    const enKeys = collectKeyPaths(en as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(arKeys);
  });

  it('contains all 9 coherent settings groups in both languages', () => {
    const expectedTabs = [
      'providers',
      'voice',
      'companion',
      'memory',
      'skills',
      'privacy',
      'appearance',
      'sync',
      'about',
    ];
    expect(Object.keys(en.settings.tabs)).toEqual(expectedTabs);
    expect(Object.keys(ar.settings.tabs)).toEqual(expectedTabs);
  });

  it('does not contain stale Phase-1 claims disabling mic/screen/computer-use (AUD-019)', () => {
    const joinedEn = en.settings.privacyPoints.join(' ').toLowerCase();
    const joinedAr = ar.settings.privacyPoints.join(' ');
    expect(joinedEn).not.toContain('remain disabled in this phase');
    expect(joinedAr).not.toContain('لم تُفعّل في هذه المرحلة بعد');
    expect(joinedEn).toContain('safestorage');
    expect(joinedEn).toContain('indexeddb');
  });
});
