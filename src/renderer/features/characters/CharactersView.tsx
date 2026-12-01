/**
 * Characters Gallery — Orbital Celestial Showroom (§4).
 *
 * Hosts the curved 3D Orbital Showroom carousel while preserving existing
 * conversation history, AI providers, permissions, and memory.
 *
 * @module renderer/features/characters/CharactersView
 */

import React, { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import {
  normalizeCharacterId,
  type CelestialCharacterDefinition,
} from '../../../shared/characters/catalog';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

const OrbitalShowroom = React.lazy(() => import('../../components/celestial/OrbitalShowroom'));

export default function CharactersView() {
  const { t, i18n } = useTranslation();
  const { petSettings, updatePetSettings } = useChatStore();
  const { speakText, isSpeaking, stopSpeaking } = useVoiceStore();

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
    <div className="characters-view characters-view-scroll">
      <div className="tasks-header">
        <div>
          <h2>{t('characters.title')}</h2>
          <p className="api-key-desc">{t('characters.subtitle')}</p>
        </div>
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

      <div className="settings-feedback settings-feedback-ok">
        {t('characters.sharedIntelligenceNote')}
      </div>
    </div>
  );
}
