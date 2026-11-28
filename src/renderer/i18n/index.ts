/**
 * Internationalization (i18n) setup — Arabic (RTL) & English (LTR).
 *
 * Updates `document.documentElement.lang` and `dir` automatically when the
 * active language changes and persists the choice locally.
 *
 * @module renderer/i18n
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ar from './locales/ar';
import en from './locales/en';

export type SupportedLanguage = 'ar' | 'en';

const LANGUAGE_STORAGE_KEY = 'zack-language';

export function getStoredLanguage(): SupportedLanguage {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'ar';
}

export function applyDocumentDirection(lang: SupportedLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

export async function setAppLanguage(lang: SupportedLanguage): Promise<void> {
  applyDocumentDirection(lang);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage restriction
  }
  await i18n.changeLanguage(lang);
}

const initialLanguage = getStoredLanguage();
applyDocumentDirection(initialLanguage);

void i18n.use(initReactI18next).init({
  resources: {
    ar: { translation: ar },
    en: { translation: en },
  },
  lng: initialLanguage,
  fallbackLng: 'ar',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
