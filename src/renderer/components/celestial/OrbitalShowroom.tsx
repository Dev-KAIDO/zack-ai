/**
 * OrbitalShowroom — Accessible interactive 3D orbital carousel for browsing,
 * previewing, and activating celestial companions in Zack AI (§4).
 *
 * Includes:
 *  - Smooth multi-body Three.js WebGL orbital arc (`OrbitalShowroomEngine`)
 *  - Pointer drag, 3D raycast picking, prev/next buttons, keyboard arrows,
 *    and horizontal trackpad/Shift+wheel navigation without hijacking vertical scroll
 *  - Full 2D depth-scaled orbital arc fallback when WebGL is unavailable
 *
 * @module renderer/components/celestial/OrbitalShowroom
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Orbit,
  Square,
  Volume2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  computeOrbitalSlotPose,
  OrbitalShowroomEngine,
  stepCatalogIndex,
  type SceneEngineStatus,
} from '../../../shared/celestial';
import {
  CHARACTER_CATALOG,
  normalizeCharacterId,
  type CelestialCharacterDefinition,
  type CharacterId,
} from '../../../shared/characters/catalog';
import type { CompanionEmotion, QualityTier } from '../../../shared/types';
import {
  getCelestialPreviewImageUrl,
  resolveCelestialTextures,
} from '../../celestial/texture-manifest';

interface OrbitalShowroomProps {
  activeCharacterId: CharacterId | string;
  qualityTier?: QualityTier;
  reducedMotion?: boolean;
  isSpeaking?: boolean;
  paused?: boolean;
  onSelectCharacter: (char: CelestialCharacterDefinition) => Promise<void> | void;
  onPreviewVoice: (char: CelestialCharacterDefinition) => void;
}

const PREVIEW_EMOTIONS: CompanionEmotion[] = [
  'idle',
  'curious',
  'thinking',
  'speaking',
  'celebrating',
];

export default function OrbitalShowroom({
  activeCharacterId,
  qualityTier = 'auto',
  reducedMotion = false,
  isSpeaking = false,
  paused = false,
  onSelectCharacter,
  onPreviewVoice,
}: OrbitalShowroomProps) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const normalizedActive = normalizeCharacterId(activeCharacterId);

  const initialIdx = Math.max(
    0,
    CHARACTER_CATALOG.findIndex((c) => c.id === normalizedActive)
  );

  const [focusedIndex, setFocusedIndex] = useState<number>(initialIdx);
  const [previewEmotion, setPreviewEmotion] = useState<CompanionEmotion>('idle');
  const [engineStatus, setEngineStatus] = useState<SceneEngineStatus>('initializing');
  const [textureWarning, setTextureWarning] = useState<boolean>(false);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(false);
  const [announcement, setAnnouncement] = useState<string>('');
  const [docHidden, setDocHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false
  );

  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OrbitalShowroomEngine | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    lastX: number;
    moved: boolean;
  }>({ active: false, startX: 0, lastX: 0, moved: false });
  const lastWheelStepAt = useRef<number>(0);

  const focusedChar = CHARACTER_CATALOG[focusedIndex] ?? CHARACTER_CATALOG[0];
  const activeEmotion: CompanionEmotion = isSpeaking ? 'speaking' : previewEmotion;
  const totalCount = CHARACTER_CATALOG.length;

  const initialConfigRef = useRef({
    focusedCharacterId: focusedChar.id,
    emotion: activeEmotion,
    qualityTier,
    reducedMotion,
  });

  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const init = initialConfigRef.current;

    const engine = new OrbitalShowroomEngine({
      catalog: CHARACTER_CATALOG,
      focusedCharacterId: init.focusedCharacterId,
      emotion: init.emotion,
      qualityTier: init.qualityTier,
      reducedMotion: init.reducedMotion,
      resolveTextures: resolveCelestialTextures,
      onStatusChange: (nextStatus) => setEngineStatus(nextStatus),
      onTextureError: () => setTextureWarning(true),
    });
    engineRef.current = engine;

    const ok = engine.mount(host);
    if (!ok) {
      setEngineStatus('fallback-2d');
    }

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              engine.resize(entry.contentRect.width, entry.contentRect.height);
            }
          })
        : null;
    ro?.observe(host);

    return () => {
      ro?.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setFocusedCharacter(focusedChar.id);
  }, [focusedChar.id]);

  useEffect(() => {
    engineRef.current?.setEmotion(activeEmotion);
  }, [activeEmotion]);

  useEffect(() => {
    engineRef.current?.setQuality(qualityTier, reducedMotion);
  }, [qualityTier, reducedMotion]);

  useEffect(() => {
    engineRef.current?.setPaused(paused || docHidden);
  }, [paused, docHidden]);

  const stepFocus = (delta: number) => {
    const nextIdx = stepCatalogIndex(focusedIndex, delta, totalCount);
    setFocusedIndex(nextIdx);
    const nextChar = CHARACTER_CATALOG[nextIdx];
    const name = isEn ? nextChar.localizedName.en : nextChar.localizedName.ar;
    setAnnouncement(t('characters.announcedFocus', { name }));
  };

  const focusById = (id: CharacterId) => {
    const idx = CHARACTER_CATALOG.findIndex((c) => c.id === id);
    if (idx >= 0) {
      setFocusedIndex(idx);
    }
  };

  const activateChar = async (char: CelestialCharacterDefinition) => {
    await onSelectCharacter(char);
    setPreviewEmotion('celebrating');
    setTimeout(() => {
      setPreviewEmotion((curr) => (curr === 'celebrating' ? 'idle' : curr));
    }, 1800);
    const name = isEn ? char.localizedName.en : char.localizedName.ar;
    setAnnouncement(t('characters.announcedSelected', { name }));
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      lastX: e.clientX,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events in tests
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      engineRef.current?.setPointerNormalized(nx, ny);
    }

    if (!dragStateRef.current.active) return;
    const dxTotal = e.clientX - dragStateRef.current.startX;
    if (Math.abs(dxTotal) > 6) {
      dragStateRef.current.moved = true;
    }
    dragStateRef.current.lastX = e.clientX;
    engineRef.current?.setDragDeltaRadians(-dxTotal * 0.0085);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.active = false;

    if (wasMoved) {
      const snappedIdx = engineRef.current?.commitDragAndResolveIndex();
      if (typeof snappedIdx === 'number' && snappedIdx >= 0 && snappedIdx < totalCount) {
        setFocusedIndex(snappedIdx);
      }
      return;
    }

    // Single click: raycast into 3D scene to center a side body or activate centered body
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const picked = engineRef.current?.pickBodyAtNdc(ndcX, ndcY);
      if (picked) {
        if (picked === focusedChar.id) {
          void activateChar(focusedChar);
        } else {
          focusById(picked);
        }
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    // Rotate carousel ONLY on horizontal trackpad swipes or Shift+Wheel so normal page scroll works cleanly
    const isHorizontalIntent = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15;
    if (!isHorizontalIntent && !e.shiftKey) return;

    e.preventDefault();
    const now = performance.now();
    if (now - lastWheelStepAt.current < 190) return;
    lastWheelStepAt.current = now;

    const deltaVal = isHorizontalIntent ? e.deltaX : e.deltaY;
    if (Math.abs(deltaVal) < 4) return;
    stepFocus(deltaVal > 0 ? 1 : -1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepFocus(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepFocus(1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocusedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setFocusedIndex(totalCount - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void activateChar(focusedChar);
    }
  };

  const isFallback = engineStatus === 'fallback-2d' || engineStatus === 'context-lost';
  const focusedWheelAngle = (focusedIndex / totalCount) * Math.PI * 2;

  const fallbackBodies = useMemo(() => {
    return CHARACTER_CATALOG.map((char, idx) => {
      const pose = computeOrbitalSlotPose(idx, totalCount, focusedWheelAngle, char.visual.scale);
      return { char, idx, pose };
    }).sort((a, b) => a.pose.z - b.pose.z);
  }, [totalCount, focusedWheelAngle]);

  const focusedName = isEn ? focusedChar.localizedName.en : focusedChar.localizedName.ar;
  const focusedIdentity = isEn
    ? focusedChar.scientificIdentity.en
    : focusedChar.scientificIdentity.ar;
  const focusedIsActive = normalizedActive === focusedChar.id;

  return (
    <section
      className="orbital-showroom"
      aria-label={t('characters.title')}
    >
      {/* Accessible screen-reader status announcement */}
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {/* Main Curved 3D Orbital Showroom Stage */}
      <div
        className="orbital-showroom-stage"
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label={`${focusedName} — ${focusedIdentity}`}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={() => {
          dragStateRef.current.active = false;
        }}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
      >
        <div ref={hostRef} className="celestial-canvas-host" />

        {isFallback && (
          <div className="orbital-2d-fallback" role="group" aria-label={t('celestial.webglFallback2d')}>
            <svg className="orbital-2d-arc-svg" viewBox="0 0 600 260" aria-hidden="true">
              <ellipse
                cx="300"
                cy="132"
                rx="235"
                ry="62"
                fill="none"
                stroke="rgba(216, 166, 87, 0.28)"
                strokeWidth="1.5"
              />
            </svg>
            {fallbackBodies.map(({ char, idx, pose }) => {
              const thumb = getCelestialPreviewImageUrl(char.visual.textureSet);
              const sizePx = Math.round(88 * pose.scale);
              const leftPct = 50 + (pose.x / 3.45) * 38;
              const topPct = 52 - pose.y * 60;
              const charName = isEn ? char.localizedName.en : char.localizedName.ar;
              const isFocusedItem = idx === focusedIndex;

              return (
                <button
                  key={char.id}
                  type="button"
                  className={`orbital-2d-item ${isFocusedItem ? 'orbital-2d-item-focused' : ''}`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${sizePx}px`,
                    height: `${sizePx}px`,
                    opacity: pose.brightness,
                    zIndex: Math.round((pose.z + 4) * 10),
                  }}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (isFocusedItem) {
                      void activateChar(char);
                    } else {
                      setFocusedIndex(idx);
                    }
                  }}
                  aria-label={charName}
                >
                  {thumb && (
                    <img src={thumb} alt={charName} className="celestial-fallback-texture" draggable={false} />
                  )}
                  <span className="celestial-fallback-shade" aria-hidden="true" />
                </button>
              );
            })}
            <span className="orbital-2d-status-pill">{t('celestial.webglFallback2d')}</span>
          </div>
        )}

        {/* Restrained Spacecraft Observatory HUD Corner Labels (UI never rotates) */}
        <div className="orbital-stage-hud" aria-hidden="true">
          <div className="orbital-hud-pill">
            <span className="orbital-hud-dot" />
            <span>{t('characters.hudBayLabel')}</span>
            <span className="orbital-hud-sep">·</span>
            <span dir="ltr">
              {String(focusedIndex + 1).padStart(2, '0')} / {String(totalCount).padStart(2, '0')}
            </span>
          </div>
          <div className="orbital-hud-pill">
            <span>{t(`characters.classification.${focusedChar.classification}`)}</span>
            <span className="orbital-hud-sep">·</span>
            <span>
              {t('characters.hudTiltLabel', { tilt: focusedChar.visual.orbitTilt.toFixed(1) })}
            </span>
          </div>
        </div>

        {/* Stationary Carousel Controls Overlay (UI never rotates) */}
        <button
          type="button"
          className="orbital-nav-btn orbital-nav-prev"
          onClick={(e) => {
            e.stopPropagation();
            stepFocus(-1);
          }}
          aria-label={t('characters.prevCompanion')}
          title={t('characters.prevCompanion')}
        >
          <ChevronLeft size={20} />
        </button>

        <button
          type="button"
          className="orbital-nav-btn orbital-nav-next"
          onClick={(e) => {
            e.stopPropagation();
            stepFocus(1);
          }}
          aria-label={t('characters.nextCompanion')}
          title={t('characters.nextCompanion')}
        >
          <ChevronRight size={20} />
        </button>

        <div className="orbital-stage-caption">
          <span>{t('characters.carouselControlsHint')}</span>
        </div>
      </div>

      {/* Horizontal Companion Selection Dock (click or carousel controls to focus) */}
      <div className="orbital-dock" role="tablist" aria-label={t('characters.title')}>
        {CHARACTER_CATALOG.map((char, idx) => {
          const isFocused = idx === focusedIndex;
          const isSelected = normalizedActive === char.id;
          const name = isEn ? char.localizedName.en : char.localizedName.ar;
          const thumb = getCelestialPreviewImageUrl(char.visual.textureSet);

          return (
            <button
              key={char.id}
              type="button"
              role="tab"
              aria-selected={isFocused}
              className={`orbital-dock-tab ${isFocused ? 'orbital-dock-tab-focused' : ''} ${
                isSelected ? 'orbital-dock-tab-active' : ''
              }`}
              onClick={() => focusById(char.id)}
            >
              <span className="orbital-dock-thumb" aria-hidden="true">
                {thumb && <img src={thumb} alt="" draggable={false} />}
              </span>
              <span className="orbital-dock-label">{name}</span>
              {isSelected && (
                <span
                  className="cap-badge cap-badge-highlight"
                  title={t('characters.activeBadge')}
                  aria-label={t('characters.activeBadge')}
                >
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Focused Companion Inspector Deck */}
      <div className="orbital-inspector-card">
        <div className="orbital-inspector-header">
          <div className="orbital-inspector-main">
            <div className="api-key-title-row">
              <h3>{focusedName}</h3>
              <span className="cap-badge">
                {t(`characters.classification.${focusedChar.category}`)}
              </span>
              {focusedChar.id === 'earth' && (
                <span className="cap-badge cap-badge-highlight">{t('characters.primaryTag')}</span>
              )}
              {focusedIsActive && (
                <span className="status-badge status-badge-ok">
                  <Check size={12} aria-hidden="true" /> {t('characters.activeBadge')}
                </span>
              )}
            </div>

            <p className="orbital-tagline-line">
              {isEn ? focusedChar.taglineEn : focusedChar.taglineAr}
            </p>
          </div>

          <div className="orbital-inspector-actions">
            <button
              type="button"
              className={focusedIsActive ? 'btn-secondary' : 'btn-primary'}
              onClick={() => void activateChar(focusedChar)}
              disabled={focusedIsActive}
            >
              {focusedIsActive ? (
                <>
                  <Check size={14} aria-hidden="true" /> {t('characters.activeBadge')}
                </>
              ) : (
                <>
                  <Orbit size={14} aria-hidden="true" /> {t('characters.selectBtn')}
                </>
              )}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onPreviewVoice(focusedChar)}
            >
              {isSpeaking ? (
                <>
                  <Square size={14} aria-hidden="true" /> {t('voice.stopSpeakingBtn')}
                </>
              ) : (
                <>
                  <Volume2 size={14} aria-hidden="true" /> {t('characters.previewVoiceBtn')}
                </>
              )}
            </button>
            <button
              type="button"
              className="btn-secondary btn-xs"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((prev) => !prev)}
            >
              {detailsOpen ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
              <span>{detailsOpen ? t('characters.detailsHide') : t('characters.detailsShow')}</span>
            </button>
          </div>
        </div>

        {textureWarning && (
          <div className="settings-feedback" role="status">
            {t('characters.textureFallbackNotice')}
          </div>
        )}

        {detailsOpen && (
          <div className="orbital-details-drawer">
            <p className="character-scientific">{focusedIdentity}</p>
            {focusedChar.visual.orbitalAccent && (
              <p className="api-key-desc">
                {isEn
                  ? focusedChar.visual.orbitalAccent.labelEn
                  : focusedChar.visual.orbitalAccent.labelAr}
              </p>
            )}
            <p className="character-role">{isEn ? focusedChar.roleEn : focusedChar.roleAr}</p>
            <div className="character-emotion-bar">
              <span className="character-role">{t('characters.emotionPreviewLabel')}</span>
              <div className="character-emotion-pills">
                {PREVIEW_EMOTIONS.map((emo) => (
                  <button
                    key={emo}
                    type="button"
                    className={`lang-btn ${previewEmotion === emo ? 'lang-btn-active' : ''}`}
                    onClick={() => setPreviewEmotion(emo)}
                  >
                    {t(`celestial.emotions.${emo}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
