/**
 * Characters Gallery — Browse and switch between Zack's Solar System cast.
 *
 * Switching characters updates presentation, personality prompt, and voice pacing
 * without changing conversation context, AI providers, or permissions (§3.3).
 *
 * @module renderer/features/characters/CharactersView
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { CHARACTER_CATALOG, type CharacterProfile } from '../../../shared/characters/catalog';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

function toCssHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export default function CharactersView() {
  const { t, i18n } = useTranslation();
  const { petSettings, updatePetSettings } = useChatStore();
  const { speakText, isSpeaking, stopSpeaking } = useVoiceStore();

  const isEn = i18n.language === 'en';
  const activeId = petSettings.activeCharacterId ?? 'zack';

  const handleSelectCharacter = async (char: CharacterProfile) => {
    await updatePetSettings({ activeCharacterId: char.id });
    window.electronAPI?.chat.updateMood('happy');
    const greeting = isEn ? char.greetingEn : char.greetingAr;
    window.electronAPI?.chat.showBubble(greeting.slice(0, 56));
  };

  const handlePreviewVoice = (char: CharacterProfile) => {
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    const greeting = isEn ? char.greetingEn : char.greetingAr;
    void speakText(greeting, isEn ? 'en' : 'ar');
  };

  return (
    <div className="characters-view">
      <div className="tasks-header">
        <div>
          <h2>{t('characters.title')}</h2>
          <p className="api-key-desc">{t('characters.subtitle')}</p>
        </div>
      </div>

      <div className="settings-feedback settings-feedback-ok">
        {t('characters.sharedIntelligenceNote')}
      </div>

      <div className="characters-grid">
        {CHARACTER_CATALOG.map((char) => {
          const isSelected = activeId === char.id;
          const primaryHex = toCssHex(char.visual.primaryColor);
          const secondaryHex = toCssHex(char.visual.secondaryColor);
          const accentHex = toCssHex(char.visual.accentColor);

          return (
            <div
              key={char.id}
              className={`character-card ${isSelected ? 'character-card-active' : ''}`}
            >
              <div className="character-orb-wrap">
                <div
                  className="character-orb"
                  style={{
                    background: `radial-gradient(circle at 32% 32%, ${secondaryHex}, ${primaryHex})`,
                    boxShadow: `0 0 24px ${toCssHex(char.visual.auraColor)}55`,
                  }}
                >
                  <span className="character-orb-emoji">{char.emoji}</span>
                  {char.visual.hasRing && (
                    <span
                      className="character-orb-ring"
                      style={{ borderColor: accentHex }}
                    />
                  )}
                </div>
              </div>

              <div className="character-card-body">
                <div className="api-key-title-row">
                  <h4>{isEn ? char.nameEn : char.nameAr}</h4>
                  <span className="cap-badge">
                    {t(`characters.classification.${char.classification}`)}
                  </span>
                </div>
                <p className="api-key-desc">{isEn ? char.taglineEn : char.taglineAr}</p>
                <p className="character-role">{isEn ? char.roleEn : char.roleAr}</p>
              </div>

              <div className="api-key-actions">
                <button
                  type="button"
                  className={isSelected ? 'btn-secondary' : 'btn-primary'}
                  onClick={() => void handleSelectCharacter(char)}
                  disabled={isSelected}
                >
                  {isSelected ? t('characters.activeBadge') : t('characters.selectBtn')}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handlePreviewVoice(char)}
                >
                  {isSpeaking ? t('voice.stopSpeakingBtn') : t('characters.previewVoiceBtn')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
