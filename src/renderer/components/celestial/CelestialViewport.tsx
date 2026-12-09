/**
 * CelestialViewport — Reusable accessible Three.js WebGL companion viewport
 * with lifecycle pause, pointer/keyboard orbit inspection, reduced-motion mode,
 * and automatic 2D textured astronomical fallback when WebGL is unavailable.
 *
 * @module renderer/components/celestial/CelestialViewport
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CelestialSceneEngine,
  type SceneEngineStatus,
} from '../../../shared/celestial';
import {
  getCharacterProfile,
  type CharacterId,
} from '../../../shared/characters/catalog';
import type { CompanionEmotion, QualityTier } from '../../../shared/types';
import {
  getCelestialPreviewImageUrl,
  resolveCelestialTextures,
} from '../../celestial/texture-manifest';

interface CelestialViewportProps {
  characterId: CharacterId | string;
  emotion?: CompanionEmotion;
  qualityTier?: QualityTier;
  reducedMotion?: boolean;
  audioAmplitude?: number;
  compact?: boolean;
  interactive?: boolean;
  paused?: boolean;
  presentationMode?: 'hero' | 'card' | 'comparison' | 'compact';
  transparentBackground?: boolean;
  className?: string;
  onActivate?: () => void;
}

export default function CelestialViewport({
  characterId,
  emotion = 'idle',
  qualityTier = 'auto',
  reducedMotion = false,
  audioAmplitude = 0,
  compact = false,
  interactive = true,
  paused = false,
  presentationMode,
  transparentBackground,
  className = '',
  onActivate,
}: CelestialViewportProps) {
  const { t, i18n } = useTranslation();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CelestialSceneEngine | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });

  const [engineStatus, setEngineStatus] = useState<SceneEngineStatus>('initializing');
  const [docHidden, setDocHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [inView, setInView] = useState(true);

  const profile = getCharacterProfile(characterId);
  const isEn = i18n.language === 'en';
  const bodyName = isEn ? profile.localizedName.en : profile.localizedName.ar;
  const scientificDesc = isEn
    ? profile.scientificIdentity.en
    : profile.scientificIdentity.ar;
  const previewUrl = getCelestialPreviewImageUrl(profile.visual.textureSet);

  const resolvedMode = presentationMode ?? (compact ? 'compact' : 'card');
  const isTransparent = transparentBackground ?? resolvedMode === 'hero';
  const heroCameraFactor =
    resolvedMode === 'hero' ? (profile.visual.rings ? 1.24 : 1.08) : 1.0;

  const initialConfigRef = useRef({
    characterId: profile.id,
    emotion,
    qualityTier,
    reducedMotion,
    cameraDistanceFactor: heroCameraFactor,
  });
  initialConfigRef.current = {
    characterId: profile.id,
    emotion,
    qualityTier,
    reducedMotion,
    cameraDistanceFactor: heroCameraFactor,
  };

  useEffect(() => {
    const onVisChange = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const init = initialConfigRef.current;

    const engine = new CelestialSceneEngine({
      characterId: init.characterId,
      emotion: init.emotion,
      qualityTier: init.qualityTier,
      reducedMotion: init.reducedMotion,
      compact,
      transparentBackground: isTransparent,
      cameraDistanceFactor: init.cameraDistanceFactor,
      resolveTextures: resolveCelestialTextures,
      onStatusChange: (nextStatus) => setEngineStatus(nextStatus),
    });
    engineRef.current = engine;

    const mounted = engine.mount(host);
    if (!mounted) {
      setEngineStatus('fallback-2d');
    }

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              const { width, height } = entry.contentRect;
              engine.resize(width, height);
            }
          })
        : null;
    resizeObserver?.observe(host);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const visible = entries.some((e) => e.isIntersecting);
              setInView(visible);
            },
            { threshold: 0.05 }
          )
        : null;
    intersectionObserver?.observe(host);

    return () => {
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, [compact, isTransparent]);

  useEffect(() => {
    engineRef.current?.setCameraDistanceFactor(heroCameraFactor);
  }, [heroCameraFactor]);

  useEffect(() => {
    engineRef.current?.setCharacter(profile.id);
  }, [profile.id]);

  useEffect(() => {
    engineRef.current?.setEmotion(emotion);
  }, [emotion]);

  useEffect(() => {
    engineRef.current?.setQuality(qualityTier, reducedMotion);
  }, [qualityTier, reducedMotion]);

  useEffect(() => {
    engineRef.current?.setAudioAmplitude(audioAmplitude);
  }, [audioAmplitude]);

  useEffect(() => {
    engineRef.current?.setPaused(paused || docHidden || !inView);
  }, [paused, docHidden, inView]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events in unit environments
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      engineRef.current?.setPointerNormalized(nx, ny);
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.hypot(dx, dy) > 3) {
      dragRef.current.moved = true;
    }
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    engineRef.current?.nudgeOrbit(dx * 0.012, dy * 0.008);
  };

  const handlePointerUp = () => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (wasClick && onActivate) {
      onActivate();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      engineRef.current?.nudgeOrbit(-0.18, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      engineRef.current?.nudgeOrbit(0.18, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      engineRef.current?.nudgeOrbit(0, -0.14);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      engineRef.current?.nudgeOrbit(0, 0.14);
    } else if ((e.key === 'Enter' || e.key === ' ') && onActivate) {
      e.preventDefault();
      onActivate();
    }
  };

  const isFallback = engineStatus === 'fallback-2d' || engineStatus === 'context-lost';

  return (
    <div
      className={`celestial-viewport ${compact ? 'celestial-viewport-compact' : ''} celestial-viewport-${resolvedMode} ${isTransparent ? 'celestial-viewport-transparent' : ''} ${className}`}
      role="img"
      aria-label={`${bodyName} — ${scientificDesc}`}
      tabIndex={interactive ? 0 : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
      onKeyDown={handleKeyDown}
    >
      <div ref={hostRef} className="celestial-canvas-host" />

      {isFallback && (
        <div className="celestial-2d-fallback" role="status">
          <div
            className={`celestial-fallback-sphere ${profile.visual.emission ? 'celestial-fallback-star' : ''}`}
            style={{
              boxShadow: `0 0 ${compact ? 18 : 34}px #${profile.visual.auraColor.toString(16).padStart(6, '0')}66`,
            }}
          >
            {previewUrl && (
              <img
                src={previewUrl}
                alt={bodyName}
                className="celestial-fallback-texture"
                draggable={false}
              />
            )}
            <span className="celestial-fallback-shade" aria-hidden="true" />
          </div>
          {!compact && (
            <span className="celestial-fallback-caption">
              {engineStatus === 'context-lost'
                ? t('celestial.contextLostFallback')
                : t('celestial.webglFallback2d')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
