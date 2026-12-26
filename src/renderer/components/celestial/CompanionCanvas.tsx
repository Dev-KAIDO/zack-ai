/**
 * CompanionCanvas — Reusable high-DPI lightweight Canvas2D component
 * rendering any of the 10 Solar System bodies in any of the 3 visual styles
 * (`voxel` | `glass` | `soft`) at 60fps with zero WebGL context overhead.
 *
 * @module renderer/components/celestial/CompanionCanvas
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getCharacterProfile,
  type CharacterId,
} from '../../../shared/characters/catalog';
import {
  createCompanionMotionState,
  drawCompanion,
  stepCompanionMotion,
} from '../../../shared/companion-renderer';
import type { CompanionEmotion, CompanionStyle } from '../../../shared/types';

export interface CompanionCanvasProps {
  characterId: CharacterId | string;
  styleMode: CompanionStyle;
  emotion?: CompanionEmotion;
  reducedMotion?: boolean;
  audioAmplitude?: number;
  paused?: boolean;
  interactive?: boolean;
  radiusRatio?: number;
  showHands?: boolean;
  /** Optional future-ready target coordinate (planet radius units) for hand pointing/clicking. */
  actionTarget?: { x: number; y: number } | null;
  className?: string;
  onActivate?: () => void;
}

export default function CompanionCanvas({
  characterId,
  styleMode,
  emotion = 'idle',
  reducedMotion = false,
  audioAmplitude = 0,
  paused = false,
  interactive = false,
  radiusRatio = 0.56,
  showHands = false,
  actionTarget = null,
  className = '',
  onActivate,
}: CompanionCanvasProps) {
  const { i18n } = useTranslation();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gazeRef = useRef({ targetX: 0, targetY: 0, x: 0, y: 0, hovered: false });
  const motionRef = useRef(createCompanionMotionState());
  const propsRef = useRef({
    characterId,
    styleMode,
    emotion,
    reducedMotion,
    audioAmplitude,
    radiusRatio,
    showHands,
    actionTarget,
    paused,
  });

  const [docHidden, setDocHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [inView, setInView] = useState(true);

  const profile = getCharacterProfile(characterId);
  const isEn = i18n.language === 'en';
  const bodyName = isEn ? profile.localizedName.en : profile.localizedName.ar;

  propsRef.current = {
    characterId: profile.id,
    styleMode,
    emotion,
    reducedMotion,
    audioAmplitude,
    radiusRatio,
    showHands,
    actionTarget,
    paused: paused || docHidden || !inView,
  };

  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let disposed = false;
    let width = 0;
    let height = 0;
    let lastDrawKey = '';
    const startMs = performance.now();
    let prevMs = startMs;

    const syncSize = () => {
      const rect = host.getBoundingClientRect();
      const nextW = Math.max(16, Math.round(rect.width || host.clientWidth || 120));
      const nextH = Math.max(16, Math.round(rect.height || host.clientHeight || 120));
      const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
      if (nextW === width && nextH === height && canvas.width === Math.round(nextW * dpr)) {
        return;
      }
      width = nextW;
      height = nextH;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastDrawKey = '';
    };

    const drawFrame = (nowMs: number, stepMotion: boolean) => {
      syncSize();
      const p = propsRef.current;
      const g = gazeRef.current;
      const dtSec = stepMotion ? Math.max(0, Math.min(0.033, (nowMs - prevMs) / 1000)) : 0;
      if (stepMotion) {
        prevMs = nowMs;
      }
      const gazeK = stepMotion ? 1 - Math.exp(-dtSec * 10) : 0;
      if (stepMotion) {
        g.x += (g.targetX - g.x) * gazeK;
        g.y += (g.targetY - g.y) * gazeK;
        stepCompanionMotion(
          motionRef.current,
          dtSec,
          p.emotion,
          g.hovered,
          p.reducedMotion,
          p.actionTarget
        );
      }

      const timeSec = p.reducedMotion ? 0 : (nowMs - startMs) / 1000;
      const staticKey = `${p.characterId}|${p.styleMode}|${p.emotion}|${p.radiusRatio}|${p.showHands}|${width}x${height}`;

      if (!p.reducedMotion || staticKey !== lastDrawKey) {
        const m = motionRef.current;
        drawCompanion({
          ctx,
          characterId: p.characterId as CharacterId,
          style: p.styleMode,
          emotion: p.emotion,
          width,
          height,
          timeSec,
          gazeX: g.x,
          gazeY: g.y,
          audioAmplitude: p.audioAmplitude,
          reducedMotion: p.reducedMotion,
          radiusRatio: p.radiusRatio,
          showHands: p.showHands,
          handsActive: g.hovered,
          handPhase: m.handPhase,
          bobPhase: m.bobPhase,
          tiltRad: m.tiltRad,
          activeMix: m.activeMix,
          handPose: {
            leftX: m.leftX,
            leftY: m.leftY,
            rightX: m.rightX,
            rightY: m.rightY,
            leftRot: m.leftRot,
            rightRot: m.rightRot,
          },
          actionTarget: p.actionTarget,
        });
        lastDrawKey = staticKey;
      }
    };

    // Single guaranteed rAF loop — ResizeObserver & prop changes NEVER spawn duplicate loops!
    const tick = (nowMs: number) => {
      rafId = 0;
      if (disposed) return;
      const p = propsRef.current;
      drawFrame(nowMs, true);
      if (!p.paused && !p.reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!disposed) drawFrame(performance.now(), false);
          })
        : null;
    ro?.observe(host);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              setInView(entries.some((e) => e.isIntersecting));
            },
            { threshold: 0.05 }
          )
        : null;
    io?.observe(host);

    drawFrame(performance.now(), true);
    if (!propsRef.current.paused && !propsRef.current.reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ro?.disconnect();
      io?.disconnect();
    };
  }, [reducedMotion, paused, docHidden, inView]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    gazeRef.current.hovered = true;
    gazeRef.current.targetX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    gazeRef.current.targetY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  };

  const handlePointerLeave = () => {
    gazeRef.current.hovered = false;
    gazeRef.current.targetX = 0;
    gazeRef.current.targetY = 0;
  };

  return (
    <div
      ref={hostRef}
      className={`companion-canvas-host ${interactive ? 'companion-canvas-interactive' : ''} ${className}`.trim()}
      role={onActivate ? 'button' : 'img'}
      aria-label={bodyName}
      tabIndex={onActivate ? 0 : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onActivate}
      onKeyDown={
        onActivate
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onActivate();
              }
            }
          : undefined
      }
    >
      <canvas ref={canvasRef} className="companion-canvas-el" />
    </div>
  );
}
