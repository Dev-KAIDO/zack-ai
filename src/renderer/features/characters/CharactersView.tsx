/**
 * Planet Companion Studio — 10 Solar System bodies × 3 selectable lightweight
 * visual styles (`voxel` | `glass` | `soft`), live interactive emotion tester,
 * floating size control, voice preview, and unified 10-body comparison dialog.
 *
 * @module renderer/features/characters/CharactersView
 */

import React, { useMemo, useState } from 'react';
import { Check, Eye, MessageSquare, Sparkles, Square, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CHARACTER_CATALOG,
  getCharacterProfile,
  normalizeCharacterId,
  type CelestialCharacterDefinition,
  type CharacterId,
} from '../../../shared/characters/catalog';
import type { CompanionEmotion, CompanionStyle, PetSizePreset } from '../../../shared/types';
import CompanionCanvas from '../../components/celestial/CompanionCanvas';
import { Dialog } from '../../components/ui';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

const VISUAL_STYLES: CompanionStyle[] = ['voxel', 'glass', 'soft'];
const PET_SIZES: PetSizePreset[] = ['xs', 'small', 'medium', 'large'];
const STUDIO_EMOTIONS: CompanionEmotion[] = [
  'idle',
  'happy',
  'celebrating',
  'curious',
  'thinking',
  'speaking',
  'listening',
  'focused',
  'sleepy',
  'concerned',
  'sad',
  'error',
];
const COMPARE_EMOTIONS: CompanionEmotion[] = ['idle', 'happy', 'curious', 'thinking', 'sleepy'];

const DISPLAY_ORDER: CharacterId[] = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'moon',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
];

interface CharactersViewProps {
  onBackToChat?: () => void;
}

export default function CharactersView({ onBackToChat }: CharactersViewProps = {}) {
  const { t, i18n } = useTranslation();
  const { petSettings, updatePetSettings } = useChatStore();
  const { speakText, isSpeaking, stopSpeaking } = useVoiceStore();

  const [previewEmotion, setPreviewEmotion] = useState<CompanionEmotion>('idle');
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareEmotion, setCompareEmotion] = useState<CompanionEmotion>('idle');

  const isEn = i18n.language === 'en';
  const activeId = normalizeCharacterId(petSettings.activeCharacterId);
  const activeStyle: CompanionStyle = petSettings.visualStyle ?? 'glass';
  const activeSize: PetSizePreset = petSettings.petSize ?? 'medium';
  const activeChar = getCharacterProfile(activeId);

  const orderedCatalog = useMemo(() => {
    const map = new Map(CHARACTER_CATALOG.map((c) => [c.id, c]));
    return DISPLAY_ORDER.map((id) => map.get(id)).filter(
      (c): c is CelestialCharacterDefinition => Boolean(c)
    );
  }, []);

  const heroEmotion: CompanionEmotion = isSpeaking ? 'speaking' : previewEmotion;
  const activeName = isEn ? activeChar.localizedName.en : activeChar.localizedName.ar;
  const activeIdentity = isEn ? activeChar.scientificIdentity.en : activeChar.scientificIdentity.ar;
  const activeTagline = isEn ? activeChar.taglineEn : activeChar.taglineAr;
  const activeRole = isEn ? activeChar.roleEn : activeChar.roleAr;

  const handleSelectCharacter = async (char: CelestialCharacterDefinition) => {
    await updatePetSettings({ activeCharacterId: char.id });
    setPreviewEmotion('celebrating');
    window.setTimeout(() => {
      setPreviewEmotion((curr) => (curr === 'celebrating' ? 'idle' : curr));
    }, 1500);
    window.electronAPI?.chat.updateMood('happy');
    const greeting = isEn ? char.greetingEn : char.greetingAr;
    window.electronAPI?.chat.showBubble(greeting.slice(0, 72));
  };

  const handleSelectStyle = async (style: CompanionStyle) => {
    await updatePetSettings({ visualStyle: style });
    window.electronAPI?.chat.updateMood('happy');
  };

  const handleSelectSize = async (size: PetSizePreset) => {
    await updatePetSettings({ petSize: size });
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
    <div className="characters-view characters-view-scroll studio-shell">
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

      {/* Hero Live Preview Stage */}
      <section className="studio-hero-card">
        <div className="studio-hero-stage">
          <CompanionCanvas
            characterId={activeChar.id}
            styleMode={activeStyle}
            emotion={heroEmotion}
            reducedMotion={petSettings.reducedMotion}
            audioAmplitude={isSpeaking ? 0.55 : 0}
            interactive
            showHands
            radiusRatio={0.48}
            className="studio-hero-canvas"
          />
        </div>

        <div className="studio-hero-info">
          <div className="studio-hero-title-row">
            <h3>{activeName}</h3>
            <span className="cap-badge studio-active-pill">
              <Check size={12} aria-hidden="true" /> {t('characters.activeBadge')}
            </span>
          </div>
          <p className="studio-hero-scientific">{activeIdentity}</p>
          <p className="studio-hero-tagline">{activeTagline}</p>
          <p className="studio-hero-role">{activeRole}</p>

          <div className="studio-hero-controls">
            <button
              type="button"
              className="btn-primary studio-voice-btn"
              onClick={() => handlePreviewVoice(activeChar)}
            >
              {isSpeaking ? <Square size={14} /> : <Volume2 size={14} />}
              <span>{isSpeaking ? t('voice.stopSpeakingBtn') : t('characters.previewVoiceBtn')}</span>
            </button>

            <div className="studio-size-pills" role="group" aria-label={t('characters.sizeLabel')}>
              <span className="studio-control-label">{t('characters.sizeLabel')}:</span>
              {PET_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`studio-chip-btn ${activeSize === sz ? 'studio-chip-btn-active' : ''}`}
                  onClick={() => void handleSelectSize(sz)}
                >
                  {t(`companion.sizes.${sz}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-emotions-bar">
            <span className="studio-control-label">{t('characters.emotionPreviewLabel')}</span>
            <div className="studio-emotions-list">
              {STUDIO_EMOTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  className={`studio-chip-btn ${previewEmotion === em ? 'studio-chip-btn-active' : ''}`}
                  onClick={() => setPreviewEmotion(em)}
                >
                  {t(`celestial.emotions.${em}`)}
                </button>
              ))}
            </div>
          </div>

          <p className="studio-hud-hint">
            <Sparkles size={13} aria-hidden="true" /> {t('characters.quickHudHint')}
          </p>
        </div>
      </section>

      {/* 3 Selectable Visual Styles */}
      <section className="studio-section">
        <div className="studio-section-head">
          <h4>{t('characters.styleLabel')}</h4>
        </div>
        <div className="studio-style-grid" role="radiogroup" aria-label={t('characters.styleLabel')}>
          {VISUAL_STYLES.map((style) => {
            const selected = activeStyle === style;
            return (
              <button
                key={style}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`studio-style-card ${selected ? 'studio-style-card-active' : ''}`}
                onClick={() => void handleSelectStyle(style)}
              >
                <div className="studio-style-preview">
                  <CompanionCanvas
                    characterId={activeChar.id}
                    styleMode={style}
                    emotion={selected ? heroEmotion : 'idle'}
                    reducedMotion={petSettings.reducedMotion}
                    radiusRatio={0.56}
                    paused={!selected && compareOpen}
                  />
                </div>
                <div className="studio-style-meta">
                  <div className="studio-style-name-row">
                    <strong>{t(`characters.styles.${style}.name`)}</strong>
                    {selected && (
                      <span className="studio-check-dot" aria-hidden="true">
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                  <p>{t(`characters.styles.${style}.desc`)}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 10 Solar System Planets Grid */}
      <section className="studio-section">
        <div className="studio-section-head">
          <h4>{t('characters.previewAllBodies')}</h4>
        </div>
        <div className="studio-planet-grid">
          {orderedCatalog.map((char) => {
            const isSelected = char.id === activeId;
            const name = isEn ? char.localizedName.en : char.localizedName.ar;
            return (
              <button
                key={char.id}
                type="button"
                className={`studio-planet-card ${isSelected ? 'studio-planet-card-active' : ''}`}
                onClick={() => void handleSelectCharacter(char)}
                aria-pressed={isSelected}
              >
                <div className="studio-planet-preview">
                  <CompanionCanvas
                    characterId={char.id}
                    styleMode={activeStyle}
                    emotion={isSelected ? 'happy' : 'idle'}
                    reducedMotion={petSettings.reducedMotion}
                    radiusRatio={0.54}
                    paused={compareOpen}
                  />
                </div>
                <div className="studio-planet-meta">
                  <strong>{name}</strong>
                  <span className="studio-planet-cat">
                    {t(`characters.classification.${char.category}`)}
                  </span>
                </div>
                {isSelected && (
                  <span className="studio-planet-active-badge">
                    <Check size={11} aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <p className="characters-shared-note">{t('characters.sharedIntelligenceNote')}</p>

      {/* All 10 Bodies Side-by-Side Comparison */}
      <Dialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title={t('characters.compareTitle')}
        subtitle={t('characters.compareSubtitle')}
        closeLabel={t('common.close')}
        maxWidth={960}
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

        <div className="studio-compare-grid">
          {orderedCatalog.map((char) => {
            const isSelected = char.id === activeId;
            const name = isEn ? char.localizedName.en : char.localizedName.ar;
            return (
              <button
                key={char.id}
                type="button"
                className={`studio-planet-card ${isSelected ? 'studio-planet-card-active' : ''}`}
                onClick={() => {
                  void handleSelectCharacter(char);
                  setCompareOpen(false);
                }}
              >
                <div className="studio-planet-preview">
                  <CompanionCanvas
                    characterId={char.id}
                    styleMode={activeStyle}
                    emotion={compareEmotion}
                    reducedMotion={petSettings.reducedMotion}
                    radiusRatio={0.54}
                  />
                </div>
                <strong>{name}</strong>
              </button>
            );
          })}
        </div>
      </Dialog>
    </div>
  );
}
