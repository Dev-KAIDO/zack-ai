import { describe, expect, it, vi } from 'vitest';
import { CHARACTER_CATALOG } from '../../src/shared/characters/catalog';
import {
  computeAutoBlink,
  createCompanionMotionState,
  drawCompanion,
  getPlanetPalette,
  PLANET_PALETTES,
  stepCompanionMotion,
} from '../../src/shared/companion-renderer';
import { toZeroAlpha } from '../../src/shared/companion-renderer/eyes-and-fx';
import type { CompanionEmotion, CompanionStyle } from '../../src/shared/types';

function createMockCanvasContext(): CanvasRenderingContext2D {
  const grad = { addColorStop: vi.fn() };
  const noop = vi.fn();
  return {
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setLineDash: noop,
    drawImage: noop,
    createRadialGradient: vi.fn(() => grad),
    createLinearGradient: vi.fn(() => grad),
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
  } as unknown as CanvasRenderingContext2D;
}

describe('Lightweight 3-Style Canvas2D Companion Renderer', () => {
  it('defines palettes for all 10 Solar System bodies and keeps Mars strictly ringless', () => {
    expect(Object.keys(PLANET_PALETTES)).toHaveLength(10);
    for (const body of CHARACTER_CATALOG) {
      const p = getPlanetPalette(body.id);
      expect(p.id).toBe(body.id);
      expect(p.light).toMatch(/^#/);
    }
    expect(PLANET_PALETTES.saturn.hasRing).toBe(true);
    expect(PLANET_PALETTES.uranus.hasRing).toBe(true);
    expect(PLANET_PALETTES.mars.hasRing).toBe(false);
    expect(PLANET_PALETTES.sun.hasCorona).toBe(true);
    expect(PLANET_PALETTES.earth.hasClouds).toBe(true);
    expect(PLANET_PALETTES.neptune.hasFrost).toBe(true);
  });

  it('fades glow colors to same-hue zero alpha without muddy black halos', () => {
    expect(toZeroAlpha('rgba(255, 216, 115, 0.72)')).toBe('rgba(255, 216, 115, 0)');
    expect(toZeroAlpha('#ffd873')).toBe('rgba(255, 216, 115, 0)');
    expect(toZeroAlpha('#0ff')).toBe('rgba(0, 255, 255, 0)');
  });

  it('respects reducedMotion in auto-blink computation', () => {
    expect(computeAutoBlink(0.08, 0, true)).toBe(0);
    expect(computeAutoBlink(3.88, 0, true)).toBe(0);
    const activeBlink = computeAutoBlink(0.08, 0, false);
    expect(activeBlink).toBeGreaterThan(0);
    expect(activeBlink).toBeLessThanOrEqual(1);
  });

  it('advances continuous motion smoothly with bounded speed and honors reducedMotion', () => {
    const state = createCompanionMotionState();
    stepCompanionMotion(state, 0.016, 'idle', false, false);
    const phaseIdle = state.handPhase;
    expect(Number.isFinite(phaseIdle)).toBe(true);
    expect(phaseIdle).toBeGreaterThan(0);

    // Switching straight to excited/active should ramp speed gradually rather than jumping abruptly
    stepCompanionMotion(state, 0.016, 'happy', true, false);
    const deltaActive = state.handPhase - phaseIdle;
    expect(Number.isFinite(state.handSpeed)).toBe(true);
    expect(Number.isFinite(state.tiltRad)).toBe(true);
    expect(deltaActive).toBeGreaterThan(0);
    expect(deltaActive).toBeLessThan(0.15);

    for (let i = 0; i < 60; i++) {
      stepCompanionMotion(state, 0.016, 'error', false, false);
    }
    expect(Number.isFinite(state.handPhase)).toBe(true);
    expect(Number.isFinite(state.bobPhase)).toBe(true);
    expect(Math.abs(state.tiltRad)).toBeLessThan(0.35);

    const frozenPhase = state.handPhase;
    stepCompanionMotion(state, 0.05, 'celebrating', true, true);
    expect(state.handPhase).toBe(frozenPhase);
    expect(state.handSpeed).toBe(0);
    expect(state.tiltRad).toBe(0);
    expect(state.activeMix).toBe(1);
    stepCompanionMotion(state, 0.05, 'idle', false, true);
    expect(state.activeMix).toBe(0);
  });

  it('draws all 10 planets × 3 styles × all 11 emotions cleanly with zero exceptions', () => {
    const ctx = createMockCanvasContext();
    const styles: CompanionStyle[] = ['voxel', 'glass', 'soft'];
    const emotions: CompanionEmotion[] = [
      'idle',
      'happy',
      'curious',
      'thinking',
      'speaking',
      'listening',
      'focused',
      'sleepy',
      'concerned',
      'celebrating',
      'error',
    ];
    const motion = createCompanionMotionState();
    stepCompanionMotion(motion, 0.016, 'happy', true, false);

    for (const body of CHARACTER_CATALOG) {
      for (const style of styles) {
        for (const emotion of emotions) {
          expect(() =>
            drawCompanion({
              ctx,
              characterId: body.id,
              style,
              emotion,
              width: 140,
              height: 140,
              timeSec: 1.25,
              gazeX: 0.35,
              gazeY: -0.2,
              audioAmplitude: emotion === 'speaking' ? 0.6 : 0,
              showHands: true,
              handsActive: emotion === 'happy',
              handPhase: motion.handPhase,
              bobPhase: motion.bobPhase,
              tiltRad: motion.tiltRad,
              activeMix: motion.activeMix,
            })
          ).not.toThrow();
        }
      }
    }
  });
});
