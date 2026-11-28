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

describe('i18n locales parity (ar / en)', () => {
  it('has identical translation key paths and array lengths in ar and en', () => {
    const arKeys = collectKeyPaths(ar as unknown as Record<string, unknown>);
    const enKeys = collectKeyPaths(en as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(arKeys);
  });
});
