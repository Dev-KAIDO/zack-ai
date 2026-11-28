/**
 * Companion & Language Settings — Controls for Zack's desktop overlay,
 * interaction modes, quiet/mute controls, reduced motion, and AR/EN UI.
 *
 * @module renderer/features/settings/CompanionSettings
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { InteractionMode } from '../../../shared/types';
import { setAppLanguage, type SupportedLanguage } from '../../i18n';
import { useChatStore } from '../../stores/chat-store';

const INTERACTION_MODES: InteractionMode[] = ['normal', 'focus', 'playful', 'quiet', 'hidden'];

export default function CompanionSettings() {
  const { t, i18n } = useTranslation();
  const { petSettings, updatePetSettings, resetPetPosition } = useChatStore();
  const [resetNotice, setResetNotice] = useState(false);

  const activeLang: SupportedLanguage = i18n.language === 'en' ? 'en' : 'ar';

  const handleResetPosition = async () => {
    await resetPetPosition();
    setResetNotice(true);
    setTimeout(() => setResetNotice(false), 3000);
  };

  return (
    <div className="companion-settings">
      {/* Language / RTL-LTR Switcher */}
      <div className="settings-info-card">
        <h3>{t('settings.languageTitle')}</h3>
        <p className="api-key-desc">{t('settings.languageDesc')}</p>
        <div className="language-picker">
          <button
            type="button"
            className={`lang-btn ${activeLang === 'ar' ? 'lang-btn-active' : ''}`}
            onClick={() => void setAppLanguage('ar')}
          >
            {t('settings.langArabic')}
          </button>
          <button
            type="button"
            className={`lang-btn ${activeLang === 'en' ? 'lang-btn-active' : ''}`}
            onClick={() => void setAppLanguage('en')}
          >
            {t('settings.langEnglish')}
          </button>
        </div>
      </div>

      {/* Zack Overlay & Interaction Mode Controls */}
      <div className="settings-info-card">
        <h3>{t('companion.sectionTitle')}</h3>
        <p className="api-key-desc">{t('companion.sectionDesc')}</p>

        <div className="toggle-list">
          <label className="toggle-row">
            <span>{t('companion.visibilityLabel')}</span>
            <input
              type="checkbox"
              checked={petSettings.visible}
              onChange={(e) => void updatePetSettings({ visible: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('companion.muteLabel')}</span>
            <input
              type="checkbox"
              checked={petSettings.muted}
              onChange={(e) => void updatePetSettings({ muted: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('companion.reducedMotionLabel')}</span>
            <input
              type="checkbox"
              checked={petSettings.reducedMotion}
              onChange={(e) => void updatePetSettings({ reducedMotion: e.target.checked })}
            />
          </label>
        </div>

        <div className="mode-grid">
          {INTERACTION_MODES.map((mode) => {
            const isSelected = petSettings.mode === mode;
            return (
              <button
                key={mode}
                type="button"
                className={`mode-card ${isSelected ? 'mode-card-active' : ''}`}
                onClick={() => void updatePetSettings({ mode })}
              >
                <span className="mode-card-title">{t(`companion.modes.${mode}`)}</span>
                <span className="mode-card-desc">{t(`companion.modeDesc.${mode}`)}</span>
              </button>
            );
          })}
        </div>

        <div className="api-key-actions">
          <button type="button" className="btn-secondary" onClick={() => void handleResetPosition()}>
            {t('companion.resetPositionBtn')}
          </button>
        </div>

        {resetNotice && (
          <div className="settings-feedback settings-feedback-ok">
            {t('companion.resetPositionDone')}
          </div>
        )}
      </div>
    </div>
  );
}
