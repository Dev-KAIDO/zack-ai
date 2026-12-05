/**
 * Characters Gallery — Orbital Celestial Showroom (§4).
 *
 * Hosts the curved 3D Orbital Showroom carousel while preserving existing
 * conversation history, AI providers, permissions, and memory.
 *
 * @module renderer/features/characters/CharactersView
 */

import React, { Suspense, useState } from 'react';
import { Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CHARACTER_CATALOG,
  normalizeCharacterId,
  type CelestialCharacterDefinition,
} from '../../../shared/characters/catalog';
import type { CompanionEmotion } from '../../../shared/types';
import { Dialog } from '../../components/ui';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

const OrbitalShowroom = React.lazy(() => import('../../components/celestial/OrbitalShowroom'));
const CelestialViewport = React.lazy(() => import('../../components/celestial/CelestialViewport'));
const COMPARE_EMOTIONS: CompanionEmotion[] = ['idle', 'curious', 'speaking', 'sleepy', 'concerned'];

export default function CharactersView() {
  const { t, i18n } = useTranslation();
  const { petSettings, updatePetSettings } = useChatStore();
  const { speakText, isSpeaking, stopSpeaking } = useVoiceStore();
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareEmotion, setCompareEmotion] = useState<CompanionEmotion>('idle');

  const isEn = i18n.language === 'en';
  const activeId = normalizeCharacterId(petSettings.activeCharacterId);

  const handleSelectCharacter = async (char: CelestialCharacterDefinition) => {
    await updatePetSettings({ activeCharacterId: char.id });
    window.electronAPI?.chat.updateMood('happy');
    const greeting = isEn ? char.greetingEn : char.greetingAr;
    window.electronAPI?.chat.showBubble(greeting.slice(0, 64));
  };

  const handlePreviewVoice = (char: CelestialCharacterDefinition) => {
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    const greeting = isEn ? char.greetingEn : char.greetingAr;
    void speakText(greeting, isEn ? 'en' : 'ar', char.id);
  };

  return (
    <div className="characters-view characters-view-scroll characters-showroom-shell">
      <div className="tasks-header characters-compact-header">
        <div>
          <h2>{t('characters.title')}</h2>
          <p className="api-key-desc">{t('characters.subtitle')}</p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setCompareOpen(true)}
        >
          <Eye size={14} aria-hidden="true" /> {t('characters.compareOpenBtn')}
        </button>
      </div>

      <Suspense fallback={<div className="orbital-showroom-stage" />}>
        <OrbitalShowroom
          activeCharacterId={activeId}
          qualityTier={petSettings.qualityTier ?? 'auto'}
          reducedMotion={petSettings.reducedMotion}
          isSpeaking={isSpeaking}
          onSelectCharacter={handleSelectCharacter}
          onPreviewVoice={handlePreviewVoice}
        />
      </Suspense>

      <p className="characters-shared-note">{t('characters.sharedIntelligenceNote')}</p>

      <Dialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title={t('characters.compareTitle')}
        subtitle={t('characters.compareSubtitle')}
        closeLabel={t('common.close')}
        maxWidth={880}
      >
        <div className="compare-emotion-bar">
          <span>{t('characters.compareEmotionLabel')}</span>
          <div className="language-picker">
            {COMPARE_EMOTIONS.map((em) => (
              <button
                key={em}
                type="button"
                className={`lang-btn ${compareEmotion === em ? 'lang-btn-active' : ''}`}
                onClick={() => setCompareEmotion(em)}
              >
                {t(`celestial.emotions.${em}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="compare-grid-6">
          {CHARACTER_CATALOG.map((char) => {
            const name = isEn ? char.localizedName.en : char.localizedName.ar;
            const isSelected = char.id === activeId;
            return (
              <div
                key={char.id}
                className={`compare-card ${isSelected ? 'compare-card-active' : ''}`}
              >
                <div className="compare-stage">
                  <Suspense fallback={<div className="orbital-showroom-stage" />}>
                    <CelestialViewport
                      characterId={char.id}
                      emotion={compareEmotion}
                      qualityTier="balanced"
                      reducedMotion={petSettings.reducedMotion}
                      interactive={false}
                      onActivate={() => void handleSelectCharacter(char)}
                    />
                  </Suspense>
                </div>
                <div className="compare-card-meta">
                  <strong>{name}</strong>
                  <span>
                    {t(`characters.classification.${char.classification}`)} · eye{' '}
                    {char.visual.eyes.eyeScale.toFixed(2)} / iris{' '}
                    {(char.visual.eyes.irisRatio ?? 0.56).toFixed(2)}
                  </span>
                </div>
                <button
                  type="button"
                  className={isSelected ? 'btn-primary btn-xs' : 'btn-secondary btn-xs'}
                  onClick={() => void handleSelectCharacter(char)}
                >
                  {isSelected ? t('characters.activeBadge') : t('characters.selectBtn')}
                </button>
              </div>
            );
          })}
        </div>
      </Dialog>
    </div>
  );
}
