/**
 * Celestial Rendering Quality & Emotion Normalization Helpers
 *
 * Adapts Three.js DPR, texture resolution, geometry subdivision, star density,
 * frame-rate cap, and shader complexity to user preferences, OS reduced motion,
 * and integrated/discrete GPU capabilities (§13).
 *
 * @module shared/celestial/quality
 */

import type { CharacterState, CompanionEmotion, QualityTier } from '../types';

export type EffectiveQualityTier = 'high' | 'balanced' | 'low';
export type TextureResolution = '2k' | '1k' | '512';

export interface RenderQualityProfile {
  requestedTier: QualityTier;
  effectiveTier: EffectiveQualityTier;
  textureResolution: TextureResolution;
  maxDpr: number;
  fpsCap: number;
  sphereSegments: number;
  starCount: number;
  enableNormalMap: boolean;
  enableClouds: boolean;
  enableAtmosphereShader: boolean;
  enableCorona: boolean;
  enableSubMoon: boolean;
  antialias: boolean;
  reducedMotion: boolean;
}

const VALID_EMOTIONS: ReadonlySet<string> = new Set<CompanionEmotion>([
  'idle',
  'curious',
  'thinking',
  'speaking',
  'happy',
  'concerned',
  'focused',
  'sleepy',
  'celebrating',
  'listening',
  'sad',
  'error',
]);

/**
 * Resolve hardware-appropriate WebGL rendering profile for the requested tier.
 */
export function resolveRenderQualityProfile(options: {
  tier?: QualityTier;
  reducedMotion?: boolean;
  hardwareConcurrency?: number;
  devicePixelRatio?: number;
  compact?: boolean;
}): RenderQualityProfile {
  const requestedTier: QualityTier = options.tier ?? 'auto';
  const reducedMotion = Boolean(options.reducedMotion);
  const cores =
    options.hardwareConcurrency ??
    (typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 8);
  const dpr =
    options.devicePixelRatio ??
    (typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1);

  let effectiveTier: EffectiveQualityTier;
  if (requestedTier === 'auto') {
    if (cores <= 4) {
      effectiveTier = 'low';
    } else if (cores >= 10 && dpr >= 1.25 && !options.compact) {
      effectiveTier = 'high';
    } else {
      effectiveTier = 'balanced';
    }
  } else {
    effectiveTier = requestedTier;
  }

  if (effectiveTier === 'low') {
    return {
      requestedTier,
      effectiveTier,
      textureResolution: '512',
      maxDpr: 1.0,
      fpsCap: 30,
      sphereSegments: 32,
      starCount: options.compact ? 180 : 320,
      enableNormalMap: false,
      enableClouds: false,
      enableAtmosphereShader: false,
      enableCorona: false,
      enableSubMoon: false,
      antialias: false,
      reducedMotion,
    };
  }

  if (effectiveTier === 'high') {
    return {
      requestedTier,
      effectiveTier,
      textureResolution: options.compact ? '1k' : '2k',
      maxDpr: Math.min(dpr, 2.0),
      fpsCap: 60,
      sphereSegments: options.compact ? 48 : 64,
      starCount: options.compact ? 420 : 1200,
      enableNormalMap: true,
      enableClouds: true,
      enableAtmosphereShader: true,
      enableCorona: true,
      enableSubMoon: true,
      antialias: true,
      reducedMotion,
    };
  }

  return {
    requestedTier,
    effectiveTier,
    textureResolution: '1k',
    maxDpr: Math.min(dpr, 1.5),
    fpsCap: 48,
    sphereSegments: options.compact ? 40 : 48,
    starCount: options.compact ? 260 : 720,
    enableNormalMap: true,
    enableClouds: true,
    enableAtmosphereShader: true,
    enableCorona: true,
    enableSubMoon: true,
    antialias: true,
    reducedMotion,
  };
}

/**
 * Normalize legacy `CharacterState` events (`talking`, `sad`, `excited`, `sleeping`, etc.)
 * into the unified Phase 4+ `CompanionEmotion` vocabulary cleanly.
 */
export function mapCharacterStateToEmotion(state?: CharacterState | CompanionEmotion | string): CompanionEmotion {
  if (!state) return 'idle';
  if (VALID_EMOTIONS.has(state)) return state as CompanionEmotion;
  switch (state) {
    case 'talking':
      return 'speaking';
    case 'sad':
      return 'sad';
    case 'excited':
      return 'celebrating';
    case 'sleeping':
      return 'sleepy';
    case 'dragging':
      return 'focused';
    default:
      return 'idle';
  }
}
