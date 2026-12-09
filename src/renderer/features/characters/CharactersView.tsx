/**
 * Characters Gallery — Orbital Celestial Showroom (§4).
 *
 * Hosts the curved 3D Orbital Showroom carousel while preserving existing
 * conversation history, AI providers, permissions, and memory.
 *
 * @module renderer/features/characters/CharactersView
 */

import React, { Suspense, useState } from 'react';
import { Eye, MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  normalizeCharacterId,
  type CelestialCharacterDefinition,
} from '../../../shared/characters/catalog';
import type { CompanionEmotion } from '../../../shared/types';
import { Dialog } from '../../components/ui';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

const OrbitalShowroom = React.lazy(() => import('../../components/celestial/OrbitalShowroom'));
const CelestialComparisonGrid = React.lazy(
  () => import('../../components/celestial/CelestialComparisonGrid')
);
const COMPARE_EMOTIONS: CompanionEmotion[] = ['idle', 'curious', 'speaking', 'sleepy', 'concerned'];

interface CharactersViewProps {
  onBackToChat?: () => void;
}

export default function CharactersView({ onBackToChat }: CharactersViewProps = {}) {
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
        <div className="view-header-actions">
          {onBackToChat && (
            <button
              type="button"
              className="btn-secondary nav-back-btn"
              onClick={onBackToChat}
            >
              <MessageSquare size={14} aria-hidden="true" /> {t('settings.backToChat')}
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setCompareOpen(true)}
          >
            <Eye size={14} aria-hidden="true" /> {t('characters.compareOpenBtn')}
          </button>
        </div>
      </div>

      <Suspense fallback={<div className="orbital-showroom-stage" />}>
        <OrbitalShowroom
          activeCharacterId={activeId}
          qualityTier={petSettings.qualityTier ?? 'auto'}
          reducedMotion={petSettings.reducedMotion}
          isSpeaking={isSpeaking}
          paused={compareOpen}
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

        <Suspense fallback={<div className="compare-grid-6" />}>
          <CelestialComparisonGrid
            activeId={activeId}
            emotion={compareEmotion}
            qualityTier={petSettings.qualityTier ?? 'balanced'}
            reducedMotion={petSettings.reducedMotion}
            onSelectCharacter={handleSelectCharacter}
          />
        </Suspense>
      </Dialog>
    </div>
  );
}
