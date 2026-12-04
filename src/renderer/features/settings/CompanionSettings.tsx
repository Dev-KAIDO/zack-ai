/**
 * Companion & Language Settings — Controls for Zack's desktop overlay,
 * interaction modes, quiet hours, proactive humor, reduced motion, and AR/EN UI.
 *
 * @module renderer/features/settings/CompanionSettings
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { InteractionMode, PetSizePreset } from '../../../shared/types';
import { setAppLanguage, type SupportedLanguage } from '../../i18n';
import { useChatStore } from '../../stores/chat-store';

interface CompanionSettingsProps {
  showLanguagePicker?: boolean;
  onOpenCast?: () => void;
}

const INTERACTION_MODES: InteractionMode[] = ['normal', 'focus', 'playful', 'quiet', 'hidden'];
const PET_SIZE_PRESETS: PetSizePreset[] = ['small', 'medium', 'large'];

export default function CompanionSettings({
  showLanguagePicker = true,
  onOpenCast,
}: CompanionSettingsProps) {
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
      {showLanguagePicker && (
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
      )}

      {/* Companion Overlay, Proactive Behavior & Quiet Hours */}
      <div className="settings-info-card">
        <div className="task-card-header">
          <div>
            <h3>{t('companion.sectionTitle')}</h3>
            <p className="api-key-desc">{t('companion.sectionDesc')}</p>
          </div>
          {onOpenCast && (
            <button type="button" className="btn-secondary" onClick={onOpenCast}>
              {t('settings.about.companionAction')}
            </button>
          )}
        </div>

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

          <label className="toggle-row">
            <span>{t('companion.autonomousLabel')}</span>
            <input
              type="checkbox"
              checked={petSettings.autonomousMovement !== false}
              onChange={(e) => void updatePetSettings({ autonomousMovement: e.target.checked })}
            />
          </label>

          <div className="toggle-row">
            <span>{t('companion.sizeLabel')}</span>
            <div className="language-picker">
              {PET_SIZE_PRESETS.map((size) => {
                const currentSize = petSettings.petSize ?? 'medium';
                return (
                  <button
                    key={size}
                    type="button"
                    className={`lang-btn ${currentSize === size ? 'lang-btn-active' : ''}`}
                    onClick={() => void updatePetSettings({ petSize: size })}
                  >
                    {t(`companion.sizes.${size}`)}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="toggle-row">
            <span>{t('companion.bubbleDelayLabel')}</span>
            <select
              className="chat-model-select"
              value={String(petSettings.bubbleDelayMs ?? 260)}
              onChange={(e) =>
                void updatePetSettings({ bubbleDelayMs: Number(e.target.value) })
              }
            >
              <option value="0">{t('companion.bubbleDelays.instant')}</option>
              <option value="260">{t('companion.bubbleDelays.gentle')}</option>
              <option value="650">{t('companion.bubbleDelays.deliberate')}</option>
            </select>
          </label>

          <label className="toggle-row">
            <span>{t('companion.bubbleDurationLabel')}</span>
            <select
              className="chat-model-select"
              value={String(petSettings.bubbleDurationMs ?? 4200)}
              onChange={(e) =>
                void updatePetSettings({ bubbleDurationMs: Number(e.target.value) })
              }
            >
              <option value="2500">{t('companion.bubbleDurations.brief')}</option>
              <option value="4200">{t('companion.bubbleDurations.balanced')}</option>
              <option value="6500">{t('companion.bubbleDurations.extended')}</option>
            </select>
          </label>

          <label className="toggle-row">
            <span>{t('characters.proactiveLabel')}</span>
            <input
              type="checkbox"
              checked={petSettings.proactiveEnabled !== false}
              onChange={(e) => void updatePetSettings({ proactiveEnabled: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('characters.humorLabel')}</span>
            <input
              type="checkbox"
              checked={petSettings.humorEnabled !== false}
              onChange={(e) => void updatePetSettings({ humorEnabled: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('characters.quietHoursLabel')}</span>
            <input
              type="checkbox"
              checked={Boolean(petSettings.quietHoursEnabled)}
              onChange={(e) => void updatePetSettings({ quietHoursEnabled: e.target.checked })}
            />
          </label>
        </div>

        {petSettings.quietHoursEnabled && (
          <div className="quiet-hours-row" dir="ltr">
            <input
              type="time"
              className="chat-model-select"
              value={petSettings.quietHoursStart ?? '23:00'}
              onChange={(e) => void updatePetSettings({ quietHoursStart: e.target.value })}
            />
            <span>→</span>
            <input
              type="time"
              className="chat-model-select"
              value={petSettings.quietHoursEnd ?? '07:00'}
              onChange={(e) => void updatePetSettings({ quietHoursEnd: e.target.value })}
            />
          </div>
        )}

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
