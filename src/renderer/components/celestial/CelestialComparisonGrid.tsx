/**
 * Multi-Body Comparison Grid — Displays all 6 celestial companions at identical
 * distance, lighting, and emotion via one shared WebGL CelestialComparisonEngine
 * with automatic 2D textured fallback if WebGL is unavailable.
 *
 * @module renderer/components/celestial/CelestialComparisonGrid
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CelestialComparisonEngine,
  type SceneEngineStatus,
} from '../../../shared/celestial';
import {
  CHARACTER_CATALOG,
  type CharacterId,
  type CelestialCharacterDefinition,
} from '../../../shared/characters/catalog';
import type { CompanionEmotion, QualityTier } from '../../../shared/types';
import { getCelestialPreviewImageUrl, resolveCelestialTextures } from '../../celestial/texture-manifest';

interface CelestialComparisonGridProps {
  activeId: CharacterId;
  emotion: CompanionEmotion;
  qualityTier?: QualityTier;
  reducedMotion?: boolean;
  onSelectCharacter: (char: CelestialCharacterDefinition) => Promise<void> | void;
}

export default function CelestialComparisonGrid({
  activeId,
  emotion,
  qualityTier = 'balanced',
  reducedMotion = false,
  onSelectCharacter,
}: CelestialComparisonGridProps) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const engineRef = useRef<CelestialComparisonEngine | null>(null);
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const stageMeasureRef = useRef<HTMLDivElement | null>(null);
  const [engineStatus, setEngineStatus] = useState<SceneEngineStatus>('initializing');

  useEffect(() => {
    const engine = new CelestialComparisonEngine({
      catalog: CHARACTER_CATALOG,
      emotion,
      qualityTier,
      reducedMotion,
      resolveTextures: resolveCelestialTextures,
      onStatusChange: (next) => setEngineStatus(next),
    });
    engineRef.current = engine;

    const mounted = engine.mount();
    if (!mounted) {
      setEngineStatus('fallback-2d');
    } else {
      const targets = CHARACTER_CATALOG.flatMap((c) => {
        const el = canvasRefs.current[c.id];
        return el ? [{ characterId: c.id, canvas: el }] : [];
      });
      engine.setSlotTargets(targets);
      if (stageMeasureRef.current) {
        engine.resize(
          stageMeasureRef.current.clientWidth || 260,
          stageMeasureRef.current.clientHeight || 158
        );
      }
    }

    const ro =
      typeof ResizeObserver !== 'undefined' && stageMeasureRef.current
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              const { width, height } = entry.contentRect;
              if (width > 10 && height > 10) {
                engine.resize(width, height);
              }
            }
          })
        : null;
    if (stageMeasureRef.current) {
      ro?.observe(stageMeasureRef.current);
    }

    return () => {
      ro?.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setEmotion(emotion);
  }, [emotion]);

  useEffect(() => {
    engineRef.current?.setQuality(qualityTier, reducedMotion);
  }, [qualityTier, reducedMotion]);

  const isFallback = engineStatus === 'fallback-2d' || engineStatus === 'context-lost';

  return (
    <div className="compare-grid-6">
      {CHARACTER_CATALOG.map((char, idx) => {
        const name = isEn ? char.localizedName.en : char.localizedName.ar;
        const isSelected = char.id === activeId;
        const fallbackUrl = getCelestialPreviewImageUrl(char.visual.textureSet);

        return (
          <div
            key={char.id}
            className={`compare-card ${isSelected ? 'compare-card-active' : ''}`}
          >
            <div
              ref={idx === 0 ? stageMeasureRef : undefined}
              className="compare-stage"
              role="button"
              tabIndex={0}
              aria-label={name}
              onClick={() => void onSelectCharacter(char)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void onSelectCharacter(char);
                }
              }}
            >
              {!isFallback ? (
                <canvas
                  ref={(el) => {
                    canvasRefs.current[char.id] = el;
                  }}
                  className="compare-canvas"
                  aria-hidden="true"
                />
              ) : (
                <div className="celestial-2d-fallback" role="status">
                  <div
                    className={`celestial-fallback-sphere ${
                      char.visual.emission ? 'celestial-fallback-star' : ''
                    }`}
                  >
                    {fallbackUrl && (
                      <img
                        src={fallbackUrl}
                        alt={name}
                        className="celestial-fallback-texture"
                        draggable={false}
                      />
                    )}
                    <span className="celestial-fallback-shade" aria-hidden="true" />
                  </div>
                </div>
              )}
            </div>
            <div className="compare-card-meta">
              <strong>{name}</strong>
              <span>
                {t(`characters.classification.${char.classification}`)} · eye{' '}
                {char.visual.eyes.eyeScale.toFixed(2)} / iris{' '}
                {(char.visual.eyes.irisRatio ?? 0.6).toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              className={isSelected ? 'btn-primary btn-xs' : 'btn-secondary btn-xs'}
              onClick={() => void onSelectCharacter(char)}
            >
              {isSelected ? t('characters.activeBadge') : t('characters.selectBtn')}
            </button>
          </div>
        );
      })}
    </div>
  );
}
