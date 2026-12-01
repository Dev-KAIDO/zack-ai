/**
 * Celestial Speech Telemetry — Phoneme/Viseme & Approximate RMS Luminescence Mapper
 *
 * Replaces cartoon mouth flapping (`AUD-012`) with physically inspired atmospheric
 * shimmer and solar corona energy. Explicitly tracks whether samples come from true
 * viseme timings or approximate acoustic RMS / speech boundary envelopes.
 *
 * @module shared/celestial/speech-telemetry
 */

import type { LipSyncFrame, SpeechSyncStrategy } from '../types';

export interface SpeechTelemetrySample {
  amplitude: number;
  viseme?: string;
  syncStrategy: SpeechSyncStrategy;
  luminescenceBoost: number;
}

const VISEME_ENERGY_MAP: Record<string, number> = {
  sil: 0.0,
  aa: 0.92,
  ae: 0.82,
  ah: 0.85,
  ao: 0.88,
  eh: 0.68,
  er: 0.62,
  ih: 0.56,
  iy: 0.52,
  ow: 0.78,
  uw: 0.66,
  b: 0.25,
  p: 0.28,
  m: 0.22,
  f: 0.34,
  v: 0.36,
  s: 0.42,
  z: 0.44,
  sh: 0.48,
  t: 0.38,
  d: 0.38,
  k: 0.45,
  r: 0.55,
  l: 0.5,
};

export function getVisemeEnergy(viseme?: string): number | null {
  if (!viseme) return null;
  const key = viseme.toLowerCase().trim();
  return key in VISEME_ENERGY_MAP ? VISEME_ENERGY_MAP[key] : 0.6;
}

/**
 * Resolve normalized atmospheric luminescence pulse (`0..1`) and label strategy accurately.
 */
export function resolveSpeechTelemetrySample(frame: Pick<LipSyncFrame, 'amplitude' | 'viseme'>, fallbackStrategy: SpeechSyncStrategy = 'rms-envelope-approx'): SpeechTelemetrySample {
  const visemeEnergy = getVisemeEnergy(frame.viseme);
  if (visemeEnergy !== null) {
    const combined = Math.min(1, Math.max(0, visemeEnergy * 0.7 + frame.amplitude * 0.3));
    return {
      amplitude: combined,
      viseme: frame.viseme,
      syncStrategy: 'viseme',
      luminescenceBoost: Number((combined * 0.85).toFixed(3)),
    };
  }

  const clampedAmp = Number.isFinite(frame.amplitude)
    ? Math.min(Math.max(frame.amplitude, 0), 1)
    : 0;
  return {
    amplitude: clampedAmp,
    syncStrategy: fallbackStrategy,
    luminescenceBoost: Number((clampedAmp * 0.78).toFixed(3)),
  };
}

export function smoothTelemetryAmplitude(current: number, target: number, dtSec: number): number {
  const rate = target > current ? 18 : 10;
  const alpha = Math.min(1, Math.max(0, dtSec * rate));
  return current + (target - current) * alpha;
}
