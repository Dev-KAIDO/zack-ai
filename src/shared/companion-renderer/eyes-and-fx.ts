/**
 * Shared level, straight, symmetrical eye expressions, zero-blur soft glow helpers,
 * smooth continuous motion state (eliminates phase-snap jumps on hover/mood switch),
 * and planet-specific ambient particle effects (solar flares, clouds, frost, twinkles).
 *
 * Performance invariant:
 *  - ZERO `ctx.shadowBlur` calls inside per-frame loops (software Gaussian blur lags
 *    transparent layered Windows DWM overlay windows). Uses fast radial glow fills instead.
 *
 * @module shared/companion-renderer/eyes-and-fx
 */

import type { CompanionEmotion, CompanionStyle } from '../types';
import type { PlanetVisualPalette } from './planet-palettes';

export interface CompanionHandTarget {
  /** Target position in planet-radius units relative to orb center (e.g. `{ x: 1.6, y: -0.2 }`). */
  x: number;
  y: number;
}

export interface CompanionMotionState {
  handPhase: number;
  handSpeed: number;
  bobPhase: number;
  tiltRad: number;
  activeMix: number;
  /** Smooth critically damped left/right hand coordinates (radius units relative to center). */
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftRot: number;
  rightRot: number;
}

export function createCompanionMotionState(): CompanionMotionState {
  return {
    handPhase: 0.36,
    handSpeed: 0.72,
    bobPhase: 0,
    tiltRad: 0,
    activeMix: 0,
    leftX: -1.16,
    leftY: 0.34,
    rightX: 1.16,
    rightY: 0.34,
    leftRot: -0.22,
    rightRot: 0.22,
  };
}

function getTargetHandSpeed(emotion: CompanionEmotion, handsActive: boolean): number {
  switch (emotion) {
    case 'celebrating':
      return 3.1;
    case 'happy':
      return 2.5;
    case 'thinking':
      return 1.35;
    case 'speaking':
      return 2.3;
    case 'error':
      return 2.8;
    case 'sad':
      return 0.65;
    case 'sleepy':
      return 0.42;
    case 'focused':
      return 0.65;
    case 'concerned':
      return 0.9;
    default:
      return handsActive ? 1.55 : 0.95;
  }
}

function getTargetTiltRad(emotion: CompanionEmotion, timeSec: number): number {
  switch (emotion) {
    case 'curious':
      return 0.068 + Math.sin(timeSec * 1.4) * 0.012;
    case 'concerned':
      return -0.045;
    case 'sad':
      return -0.06 + Math.sin(timeSec * 0.9) * 0.012;
    case 'sleepy':
      return 0.032 + Math.sin(timeSec * 0.8) * 0.01;
    case 'happy':
    case 'celebrating':
      return Math.sin(timeSec * 3.0) * 0.038;
    case 'error':
      return Math.sin(timeSec * 12) * 0.04;
    default:
      return 0;
  }
}

function computeHandTargets(
  emotion: CompanionEmotion,
  phase: number,
  handsActive: boolean,
  actionTarget?: CompanionHandTarget | null
): { lx: number; ly: number; rx: number; ry: number; lrot: number; rrot: number } {
  const s = Math.sin(phase);
  const c = Math.cos(phase * 0.82);

  let lx = -1.16 + c * 0.07;
  let ly = 0.34 + s * 0.09;
  let rx = 1.16 - c * 0.07;
  let ry = 0.34 + Math.sin(phase + 0.8) * 0.09;
  let lrot = -0.22 + s * 0.09;
  let rrot = 0.22 - Math.sin(phase + 0.8) * 0.09;

  switch (emotion) {
    case 'happy':
      lx = -1.2 + c * 0.08;
      ly = -0.22 + Math.abs(s) * -0.14;
      rx = 1.2 - c * 0.08;
      ry = -0.22 + Math.abs(Math.sin(phase + 0.6)) * -0.14;
      lrot = -0.45 - Math.abs(s) * 0.25;
      rrot = 0.45 + Math.abs(Math.sin(phase + 0.6)) * 0.25;
      break;
    case 'celebrating':
      lx = -1.18 + Math.sin(phase * 1.4) * 0.1;
      ly = -0.44 + Math.sin(phase * 2) * 0.12;
      rx = 1.18 - Math.sin(phase * 1.4) * 0.1;
      ry = -0.44 - Math.sin(phase * 2) * 0.12;
      lrot = -0.62 + Math.sin(phase * 2.2) * 0.26;
      rrot = 0.62 - Math.sin(phase * 2.2) * 0.26;
      break;
    case 'thinking':
      lx = -1.08 + c * 0.04;
      ly = 0.46 + s * 0.04;
      rx = 0.84 + Math.sin(phase * 1.2) * 0.04;
      ry = 0.18 + Math.cos(phase * 1.2) * 0.04;
      lrot = -0.12;
      rrot = -0.28;
      break;
    case 'curious':
      lx = -1.12;
      ly = 0.38 + s * 0.05;
      rx = 1.24 + c * 0.06;
      ry = -0.06 + s * 0.06;
      lrot = -0.18;
      rrot = 0.52 + s * 0.16;
      break;
    case 'speaking':
      lx = -1.18 + c * 0.06;
      ly = 0.2 + s * 0.16;
      rx = 1.18 - c * 0.06;
      ry = 0.2 - s * 0.16;
      lrot = -0.25 + s * 0.24;
      rrot = 0.25 + s * 0.24;
      break;
    case 'listening':
      lx = -0.98;
      ly = 0.22 + s * 0.04;
      rx = 0.98;
      ry = 0.22 + s * 0.04;
      lrot = 0.14;
      rrot = -0.14;
      break;
    case 'sad':
      lx = -0.92 + c * 0.025;
      ly = 0.58 + s * 0.03;
      rx = 0.92 - c * 0.025;
      ry = 0.58 + s * 0.03;
      lrot = 0.26;
      rrot = -0.26;
      break;
    case 'concerned':
      lx = -1.04 + s * 0.03;
      ly = 0.34;
      rx = 1.04 - s * 0.03;
      ry = 0.34;
      lrot = 0.08;
      rrot = -0.08;
      break;
    case 'error':
      lx = -1.24 + Math.sin(phase * 3.2) * 0.06;
      ly = 0.06 + Math.cos(phase * 3.6) * 0.05;
      rx = 1.24 - Math.sin(phase * 3.2) * 0.06;
      ry = 0.06 - Math.cos(phase * 3.6) * 0.05;
      lrot = -0.45 + Math.sin(phase * 4) * 0.18;
      rrot = 0.45 - Math.sin(phase * 4) * 0.18;
      break;
    case 'sleepy':
      lx = -0.96;
      ly = 0.62 + s * 0.025;
      rx = 0.96;
      ry = 0.62 + s * 0.025;
      lrot = 0.18;
      rrot = -0.18;
      break;
    case 'focused':
      lx = -1.08;
      ly = 0.42 + s * 0.025;
      rx = 1.08;
      ry = 0.42 + s * 0.025;
      lrot = -0.12;
      rrot = 0.12;
      break;
    default:
      if (handsActive) {
        // Gentle friendly wave on right hand when user hovers!
        rx = 1.26;
        ry = -0.04 + Math.sin(phase * 2.1) * 0.06;
        rrot = 0.56 + Math.sin(phase * 3.4) * 0.32;
      }
      break;
  }

  // Future-ready interactive reach/point pose for mouse, window, or text interaction!
  if (actionTarget) {
    const tx = Math.max(-1.65, Math.min(1.65, actionTarget.x));
    const ty = Math.max(-1.25, Math.min(1.25, actionTarget.y));
    if (tx >= 0) {
      rx = tx;
      ry = ty;
      rrot = Math.atan2(ty, tx) * 0.55;
    } else {
      lx = tx;
      ly = ty;
      lrot = Math.atan2(ty, -tx) * -0.55;
    }
  }

  return { lx, ly, rx, ry, lrot, rrot };
}

/**
 * Advance continuous companion motion with critically damped smoothing so
 * switching hover, mood, or action target glides organically with zero phase jumps or runaway speed.
 */
export function stepCompanionMotion(
  state: CompanionMotionState,
  dtSec: number,
  emotion: CompanionEmotion,
  handsActive: boolean,
  reducedMotion: boolean,
  actionTarget?: CompanionHandTarget | null
): void {
  if (reducedMotion) {
    state.handSpeed = 0;
    state.tiltRad = 0;
    state.activeMix = handsActive ? 1 : 0;
    const pose = computeHandTargets(emotion, 0, handsActive, actionTarget);
    state.leftX = pose.lx;
    state.leftY = pose.ly;
    state.rightX = pose.rx;
    state.rightY = pose.ry;
    state.leftRot = pose.lrot;
    state.rightRot = pose.rrot;
    return;
  }
  const dt = Math.max(0, Math.min(0.033, dtSec));
  const targetSpeed = getTargetHandSpeed(emotion, handsActive);
  const smoothK = 1 - Math.exp(-dt * 5.2);
  state.handSpeed += (targetSpeed - state.handSpeed) * smoothK;
  state.handPhase = (state.handPhase + state.handSpeed * dt) % (Math.PI * 200);

  const bobFreq =
    emotion === 'celebrating'
      ? 3.8
      : emotion === 'happy'
        ? 3.1
        : emotion === 'sad'
          ? 1.05
          : emotion === 'sleepy'
            ? 0.9
            : emotion === 'error'
              ? 2.6
              : 1.75;
  state.bobPhase = (state.bobPhase + bobFreq * dt) % (Math.PI * 200);

  const targetTilt = getTargetTiltRad(emotion, state.bobPhase);
  const tiltK = 1 - Math.exp(-dt * 6.5);
  state.tiltRad += (targetTilt - state.tiltRad) * tiltK;

  const targetActive = handsActive || Boolean(actionTarget) ? 1 : 0;
  state.activeMix += (targetActive - state.activeMix) * (1 - Math.exp(-dt * 7.5));

  const pose = computeHandTargets(emotion, state.handPhase, handsActive, actionTarget);
  const handK = 1 - Math.exp(-dt * 7.8);
  state.leftX += (pose.lx - state.leftX) * handK;
  state.leftY += (pose.ly - state.leftY) * handK;
  state.rightX += (pose.rx - state.rightX) * handK;
  state.rightY += (pose.ry - state.rightY) * handK;
  state.leftRot += (pose.lrot - state.leftRot) * handK;
  state.rightRot += (pose.rrot - state.rightRot) * handK;
}

export interface EyeRenderOptions {
  ctx: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  radius: number;
  palette: PlanetVisualPalette;
  style: CompanionStyle;
  emotion: CompanionEmotion;
  timeSec: number;
  blinkAmount: number; // 0 = open, 1 = fully closed
  gazeX: number; // -1..1
  gazeY: number; // -1..1
  audioAmplitude: number; // 0..1
  reducedMotion: boolean;
  /** 0..1 interactive glow multiplier (quiet at rest, radiant on hover/click/mood). */
  glowStrength?: number;
}

const zeroAlphaCache = new Map<string, string>();

/**
 * Convert a hex or rgb(a) color into the same RGB hue at alpha 0 so Canvas2D
 * radial gradients fade smoothly with ZERO muddy black/grey halos on transparent
 * desktop overlay windows or bright wallpapers.
 */
export function toZeroAlpha(color: string): string {
  const cached = zeroAlphaCache.get(color);
  if (cached) return cached;
  const trimmed = color.trim();
  let result = 'rgba(255, 255, 255, 0)';
  if (trimmed.startsWith('rgba(') || trimmed.startsWith('rgb(')) {
    const inner = trimmed.slice(trimmed.indexOf('(') + 1, trimmed.lastIndexOf(')'));
    const parts = inner.split(',').map((s) => s.trim());
    if (parts.length >= 3) {
      result = `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, 0)`;
    }
  } else if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      result = `rgba(${r}, ${g}, ${b}, 0)`;
    } else if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      result = `rgba(${r}, ${g}, ${b}, 0)`;
    }
  }
  zeroAlphaCache.set(color, result);
  return result;
}

export function drawSoftGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 1
): void {
  if (radius <= 0.5 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, toZeroAlpha(color));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function computeAutoBlink(timeSec: number, seed: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const cycle = 3.4 + (seed % 1.8);
  const local = ((timeSec + seed * 1.37) % cycle + cycle) % cycle;
  if (local < 0.15) {
    return Math.sin((local / 0.15) * Math.PI);
  }
  return 0;
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x - w / 2 + rad, y - h / 2);
  ctx.lineTo(x + w / 2 - rad, y - h / 2);
  ctx.quadraticCurveTo(x + w / 2, y - h / 2, x + w / 2, y - h / 2 + rad);
  ctx.lineTo(x + w / 2, y + h / 2 - rad);
  ctx.quadraticCurveTo(x + w / 2, y + h / 2, x + w / 2 - rad, y + h / 2);
  ctx.lineTo(x - w / 2 + rad, y + h / 2);
  ctx.quadraticCurveTo(x - w / 2, y + h / 2, x - w / 2, y + h / 2 - rad);
  ctx.lineTo(x - w / 2, y - h / 2 + rad);
  ctx.quadraticCurveTo(x - w / 2, y - h / 2, x - w / 2 + rad, y - h / 2);
  ctx.closePath();
}

function drawHappyArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  lineWidth: number,
  inverted = false
): void {
  ctx.beginPath();
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  const dir = inverted ? 1 : -1;
  ctx.moveTo(x - width / 2, y - dir * (height * 0.22));
  ctx.quadraticCurveTo(x, y + dir * height, x + width / 2, y - dir * (height * 0.22));
  ctx.stroke();
}

export function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number
): void {
  if (alpha <= 0.02 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draw strictly level, symmetrical eyes tuned per style (`voxel`, `glass`, `soft`)
 * with zero-blur luminous halos, animated eye gleam shimmer, and full 11-emotion expressions.
 */
export function drawSymmetricalEyes(opts: EyeRenderOptions): void {
  const {
    ctx,
    cx,
    cy,
    radius,
    palette,
    style,
    emotion,
    timeSec,
    blinkAmount,
    gazeX,
    gazeY,
    audioAmplitude,
    reducedMotion,
    glowStrength = 0,
  } = opts;

  const gx = Math.max(-1, Math.min(1, gazeX)) * radius * (style === 'glass' ? 0.085 : 0.07);
  const gy =
    Math.max(-1, Math.min(1, gazeY)) * radius * 0.055 +
    (emotion === 'thinking' ? -radius * 0.065 : emotion === 'concerned' ? radius * 0.02 : 0);

  const eyeY = cy + radius * (style === 'glass' ? 0.02 : 0.03) + gy;
  const eyeSpan = radius * (style === 'glass' ? 0.255 : 0.275);
  const leftX = cx - eyeSpan + gx;
  const rightX = cx + eyeSpan + gx;

  // Cheek blush for cute voxel & soft styles (stronger warm rosy tint on happy/celebrating/error!)
  if (style !== 'glass') {
    ctx.save();
    ctx.fillStyle =
      emotion === 'error'
        ? 'rgba(255, 108, 108, 0.36)'
        : emotion === 'happy' || emotion === 'celebrating'
          ? 'rgba(255, 134, 160, 0.38)'
          : palette.cheek;
    const cheekY = eyeY + radius * 0.165;
    const cheekOffset = eyeSpan + radius * 0.135;
    ctx.beginPath();
    ctx.ellipse(cx + gx - cheekOffset, cheekY, radius * 0.1, radius * 0.055, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + gx + cheekOffset, cheekY, radius * 0.1, radius * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Optical glass visor recessed smoothly inside the crystal orb
  if (style === 'glass') {
    const bezelW = radius * 1.04;
    const bezelH = radius * 0.56;
    const bezelY = cy + radius * 0.02;
    ctx.save();
    drawRoundedPill(ctx, cx + gx * 0.35, bezelY + gy * 0.35, bezelW, bezelH, bezelH * 0.48);
    ctx.fillStyle = palette.glassBezel;
    ctx.fill();
    ctx.lineWidth = Math.max(1, radius * 0.026);
    ctx.strokeStyle =
      emotion === 'error'
        ? 'rgba(255, 128, 118, 0.55)'
        : emotion === 'happy' || emotion === 'celebrating'
          ? 'rgba(255, 224, 148, 0.44)'
          : 'rgba(255, 255, 255, 0.24)';
    ctx.stroke();

    const innerGrad = ctx.createLinearGradient(0, bezelY - bezelH / 2, 0, bezelY + bezelH / 2);
    innerGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    innerGrad.addColorStop(0.68, 'rgba(255, 255, 255, 0.02)');
    innerGrad.addColorStop(1, 'rgba(255, 255, 255, 0.16)');
    ctx.fillStyle = innerGrad;
    ctx.fill();
    ctx.restore();
  }

  const speakingPulse =
    emotion === 'speaking' && !reducedMotion
      ? 1 + Math.min(0.24, audioAmplitude * 0.3 + Math.sin(timeSec * 12) * 0.04)
      : 1;

  const baseW = radius * (style === 'glass' ? 0.172 : style === 'voxel' ? 0.15 : 0.135);
  let baseH = radius * (style === 'glass' ? 0.268 : style === 'voxel' ? 0.228 : 0.215);
  if (emotion === 'listening' || emotion === 'curious') baseH *= 1.12;
  if (emotion === 'focused') baseH *= 0.62;
  if (emotion === 'concerned') baseH *= 0.84;
  if (emotion === 'sad') baseH *= 0.82;
  if (emotion === 'error') baseH *= 0.72;
  if (emotion === 'speaking') baseH *= speakingPulse;

  const effectiveBlink = emotion === 'sleepy' ? 1 : Math.min(1, blinkAmount);
  const openH = Math.max(radius * 0.04, baseH * (1 - effectiveBlink * 0.88));

  const eyeColor =
    style === 'glass'
      ? emotion === 'error'
        ? '#ffd0c7'
        : emotion === 'sad'
          ? '#c4e8ff'
          : emotion === 'concerned'
            ? '#ffebb8'
            : palette.glassEyeCore
      : style === 'voxel'
        ? palette.voxelEye
        : palette.softEye;

  const glowColor =
    emotion === 'error'
      ? 'rgba(255, 112, 98, 0.7)'
      : emotion === 'sad'
        ? 'rgba(116, 198, 255, 0.72)'
        : emotion === 'concerned'
          ? 'rgba(255, 200, 110, 0.62)'
          : palette.glassEyeGlow;

  // Zero-blur glowing radial aura behind luminous Glass eyes!
  if (style === 'glass') {
    const glowR = radius * (0.28 + (emotion === 'speaking' ? audioAmplitude * 0.1 : 0));
    const shimmer = reducedMotion ? 0.52 : 0.42 + Math.sin(timeSec * 3.1) * 0.12;
    drawSoftGlow(ctx, leftX, eyeY, glowR, glowColor, shimmer);
    drawSoftGlow(ctx, rightX, eyeY, glowR, glowColor, shimmer);
  }

  ctx.save();
  const isHappy = emotion === 'happy' || emotion === 'celebrating';
  const isSleepy = emotion === 'sleepy';

  if (isHappy) {
    ctx.strokeStyle = eyeColor;
    const lw = Math.max(1.8, radius * (style === 'glass' ? 0.072 : 0.068));
    drawHappyArc(ctx, leftX, eyeY + radius * 0.02, baseW * 1.18, radius * 0.135, lw, false);
    drawHappyArc(ctx, rightX, eyeY + radius * 0.02, baseW * 1.18, radius * 0.135, lw, false);
  } else if (isSleepy) {
    ctx.strokeStyle = eyeColor;
    const lw = Math.max(1.6, radius * (style === 'glass' ? 0.058 : 0.055));
    drawHappyArc(ctx, leftX, eyeY + radius * 0.01, baseW * 1.1, radius * 0.095, lw, true);
    drawHappyArc(ctx, rightX, eyeY + radius * 0.01, baseW * 1.1, radius * 0.095, lw, true);
  } else {
    ctx.fillStyle = eyeColor;
    const cornerR = style === 'voxel' ? baseW * 0.36 : baseW * 0.5;
    drawRoundedPill(ctx, leftX, eyeY, baseW, openH, cornerR);
    ctx.fill();
    drawRoundedPill(ctx, rightX, eyeY, baseW, openH, cornerR);
    ctx.fill();

    // Expressive angled brow bars for angry (`error`), worried (`concerned`), & gentle sad (`sad`) emotions!
    if (emotion === 'error' || emotion === 'concerned' || emotion === 'sad') {
      ctx.strokeStyle = style === 'glass' ? glowColor : eyeColor;
      ctx.lineWidth = Math.max(1.6, radius * 0.046);
      ctx.lineCap = 'round';
      const browY = eyeY - openH * 0.66;
      const bw = baseW * 0.72;
      const slant = emotion === 'error' ? radius * 0.068 : emotion === 'sad' ? -radius * 0.072 : -radius * 0.052;
      ctx.beginPath();
      ctx.moveTo(leftX - bw, browY - slant);
      ctx.lineTo(leftX + bw * 0.85, browY + slant);
      ctx.moveTo(rightX - bw * 0.85, browY + slant);
      ctx.lineTo(rightX + bw, browY - slant);
      ctx.stroke();
    }

    // Living shimmering eye gleam highlight (gives eyes unmistakable warmth & sparkle!)
    if (openH > baseH * 0.42 && radius >= 20) {
      const gleamPulse = reducedMotion ? 0.85 : 0.62 + Math.sin(timeSec * 3.8) * 0.32;
      ctx.fillStyle = style === 'glass' ? '#ffffff' : 'rgba(255, 255, 255, 0.92)';
      ctx.globalAlpha = gleamPulse;
      const dotR = Math.max(1.1, radius * (style === 'glass' ? 0.032 : 0.03));
      const dyOff = -openH * 0.24;
      const dxOff = -baseW * 0.18;
      ctx.beginPath();
      ctx.arc(leftX + dxOff, eyeY + dyOff, dotR, 0, Math.PI * 2);
      ctx.arc(rightX + dxOff, eyeY + dyOff, dotR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny secondary lower twinkle dot for extra lively sparkle on larger previews
      if (radius >= 40 && emotion !== 'focused' && emotion !== 'error') {
        ctx.globalAlpha = gleamPulse * 0.55;
        const smallR = Math.max(0.9, dotR * 0.52);
        ctx.beginPath();
        ctx.arc(leftX + baseW * 0.2, eyeY + openH * 0.22, smallR, 0, Math.PI * 2);
        ctx.arc(rightX + baseW * 0.2, eyeY + openH * 0.22, smallR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  if (radius < 18) return;
  drawEmotionAccents(ctx, cx, cy, radius, palette, style, emotion, timeSec, audioAmplitude, reducedMotion, glowStrength);
}

export function drawEmotionAccents(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  style: CompanionStyle,
  emotion: CompanionEmotion,
  timeSec: number,
  audioAmplitude: number,
  reducedMotion: boolean,
  glowStrength = 0
): void {
  const t = reducedMotion ? 0 : timeSec;

  // Interactive twinkling glints: ONLY bloom around the companion when the user hovers/interacts or reacts!
  if (radius >= 28 && !reducedMotion && glowStrength > 0.06) {
    const twinkleDefs = [
      { ax: -0.98, ay: -0.58, r: 0.08, sp: 2.2, ph: 0.3, col: '#eef6ff' },
      { ax: 1.02, ay: -0.34, r: 0.07, sp: 2.9, ph: 1.8, col: '#ffe9b0' },
      { ax: -0.84, ay: 0.68, r: 0.06, sp: 2.5, ph: 3.1, col: palette.accent },
    ];
    for (const tw of twinkleDefs) {
      const wave = 0.5 + 0.5 * Math.sin(t * tw.sp + tw.ph);
      if (wave > 0.38) {
        const a = (wave - 0.38) * 1.55 * glowStrength;
        drawFourPointStar(
          ctx,
          cx + radius * tw.ax,
          cy + radius * tw.ay,
          radius * tw.r * (0.65 + wave * 0.45),
          tw.col,
          a * 0.85
        );
      }
    }
  }

  if (emotion === 'thinking') {
    for (let i = 0; i < 3; i++) {
      const bob = Math.sin(t * 4.2 - i * 0.85) * radius * 0.055;
      const dx = cx + radius * (0.76 + i * 0.19);
      const dy = cy - radius * (0.6 + i * 0.14) + bob;
      const sz = radius * (0.068 + i * 0.018);
      drawSoftGlow(ctx, dx, dy, sz * 2.4, 'rgba(255, 210, 96, 0.55)', 0.75);
      ctx.save();
      ctx.fillStyle = '#ffdf82';
      if (style === 'voxel') {
        ctx.beginPath();
        ctx.roundRect(dx - sz, dy - sz, sz * 2, sz * 2, sz * 0.32);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(dx, dy, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (emotion === 'celebrating' || emotion === 'happy') {
    const count = emotion === 'celebrating' ? 5 : 3;
    const spots = [
      { x: 0.92, y: -0.66, r: 0.17, col: '#ffe082' },
      { x: -0.94, y: -0.46, r: 0.125, col: palette.accent },
      { x: 0.74, y: -0.92, r: 0.105, col: '#fff5c8' },
      { x: -0.66, y: -0.92, r: 0.115, col: '#ffe082' },
      { x: 1.12, y: -0.18, r: 0.095, col: '#a8f0ff' },
    ];
    for (let i = 0; i < count; i++) {
      const sp = spots[i];
      const twinkle = 0.52 + 0.48 * Math.sin(t * (4.6 + i * 0.7) + i * 1.3);
      const sx = cx + radius * sp.x;
      const sy = cy + radius * sp.y + Math.sin(t * 2.8 + i) * radius * 0.04;
      drawSoftGlow(ctx, sx, sy, radius * sp.r * 1.9, sp.col, twinkle * 0.45);
      drawFourPointStar(ctx, sx, sy, radius * sp.r * (0.78 + twinkle * 0.28), sp.col, twinkle);
    }
  } else if (emotion === 'curious') {
    const pulse = 0.6 + 0.4 * Math.sin(t * 3.4);
    drawFourPointStar(ctx, cx + radius * 0.88, cy - radius * 0.7, radius * 0.14, '#a6ecff', pulse);
  } else if (emotion === 'sleepy') {
    const drift = (t * 0.45) % 1;
    drawFourPointStar(
      ctx,
      cx + radius * 0.78,
      cy - radius * (0.5 + drift * 0.28),
      radius * 0.13,
      '#ffe5a0',
      0.8 - drift * 0.42
    );
    drawFourPointStar(
      ctx,
      cx - radius * 0.76,
      cy - radius * (0.64 + ((drift + 0.5) % 1) * 0.2),
      radius * 0.095,
      '#b8d8ff',
      0.65
    );
  } else if (emotion === 'listening' || emotion === 'speaking') {
    const amp = emotion === 'speaking' ? Math.max(0.22, audioAmplitude) : 0.35;
    for (let ring = 0; ring < 2; ring++) {
      const wave = (((t * 1.45) + ring * 0.5) % 1) * 0.3 * amp;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius * (1.13 + wave), 0, Math.PI * 2);
      ctx.strokeStyle = emotion === 'speaking' ? palette.accent : '#7ce8ff';
      ctx.globalAlpha = Math.max(0.05, (0.42 - wave * 1.1) * (0.62 + amp * 0.45));
      ctx.lineWidth = Math.max(1.2, radius * 0.028);
      ctx.stroke();
      ctx.restore();
    }
  } else if (emotion === 'sad') {
    // Gentle cool blue-silver aura + glistening animated falling teardrop beneath the eye!
    drawSoftGlow(ctx, cx, cy, radius * 1.4, 'rgba(104, 186, 255, 0.28)', 0.58);
    const dropPhase = reducedMotion ? 0.35 : (t * 0.72) % 1;
    const dropAlpha = dropPhase < 0.75 ? 0.92 : Math.max(0, (1 - dropPhase) * 3.6);
    const dropX = cx + radius * 0.36;
    const dropY = cy + radius * (0.14 + dropPhase * 0.44);
    const dr = radius * 0.072;
    drawSoftGlow(ctx, dropX, dropY, dr * 2.5, 'rgba(124, 214, 255, 0.65)', dropAlpha * 0.55);
    ctx.save();
    ctx.globalAlpha = dropAlpha;
    const tg = ctx.createLinearGradient(dropX, dropY - dr * 1.5, dropX, dropY + dr);
    tg.addColorStop(0, '#c8f2ff');
    tg.addColorStop(1, '#4daeff');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(dropX, dropY - dr * 1.45);
    ctx.bezierCurveTo(dropX + dr * 1.1, dropY - dr * 0.2, dropX + dr * 0.95, dropY + dr * 0.9, dropX, dropY + dr);
    ctx.bezierCurveTo(dropX - dr * 0.95, dropY + dr * 0.9, dropX - dr * 1.1, dropY - dr * 0.2, dropX, dropY - dr * 1.45);
    ctx.closePath();
    ctx.fill();
    // Crisp specular droplet glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(dropX - dr * 0.26, dropY + dr * 0.05, Math.max(0.7, dr * 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (emotion === 'concerned') {
    drawSoftGlow(ctx, cx, cy, radius * 1.42, 'rgba(255, 196, 98, 0.32)', 0.55);
  } else if (emotion === 'error') {
    // Playful animated angry / alert steam ticks at upper-right + warm coral pulse halo!
    const pulse = 0.65 + 0.35 * Math.sin(t * 10);
    drawSoftGlow(ctx, cx, cy, radius * 1.48, 'rgba(255, 92, 82, 0.42)', pulse * 0.7);
    const markX = cx + radius * 0.84;
    const markY = cy - radius * 0.72;
    const m = radius * (0.11 + pulse * 0.025);
    ctx.save();
    ctx.strokeStyle = '#ff7266';
    ctx.lineWidth = Math.max(2, radius * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(markX - m, markY - m * 0.4);
    ctx.quadraticCurveTo(markX - m * 0.1, markY - m * 0.1, markX - m * 0.35, markY - m);
    ctx.moveTo(markX + m, markY - m * 0.35);
    ctx.quadraticCurveTo(markX + m * 0.15, markY - m * 0.05, markX + m * 0.4, markY - m);
    ctx.moveTo(markX - m, markY + m * 0.55);
    ctx.quadraticCurveTo(markX - m * 0.1, markY + m * 0.25, markX - m * 0.3, markY + m);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawPlanetAmbientBehind(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  style: CompanionStyle,
  timeSec: number,
  reducedMotion: boolean,
  glowStrength = 0
): void {
  const t = reducedMotion ? 0 : timeSec;

  if (palette.hasCorona && (style === 'soft' || glowStrength > 0.04)) {
    ctx.save();
    ctx.globalAlpha = style === 'soft' ? 0.88 + glowStrength * 0.12 : Math.max(0.22, glowStrength);
    if (style === 'glass') {
      const lobes = 12;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.18);
      for (let i = 0; i < lobes; i++) {
        const angle = (i / lobes) * Math.PI * 2;
        const flareLen = radius * (1.22 + Math.sin(t * 2.8 + i * 1.9) * 0.14);
        ctx.save();
        ctx.rotate(angle);
        const fGrad = ctx.createRadialGradient(radius * 0.85, 0, 0, radius * 0.96, 0, flareLen * 0.34);
        fGrad.addColorStop(0, 'rgba(255, 224, 128, 0.64)');
        fGrad.addColorStop(0.55, 'rgba(255, 146, 46, 0.32)');
        fGrad.addColorStop(1, 'rgba(255, 110, 20, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.ellipse(radius * 0.95, 0, flareLen * 0.32, radius * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else if (style === 'soft') {
      const rays = 12;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.12);
      ctx.beginPath();
      for (let i = 0; i < rays * 2; i++) {
        const a = (i / (rays * 2)) * Math.PI * 2;
        const wave = i % 2 === 0 ? 1.24 + Math.sin(t * 2.2 + i) * 0.035 : 0.94;
        const rx = Math.cos(a) * radius * wave;
        const ry = Math.sin(a) * radius * wave;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      const sGrad = ctx.createRadialGradient(0, 0, radius * 0.7, 0, 0, radius * 1.28);
      sGrad.addColorStop(0, '#ffd463');
      sGrad.addColorStop(1, '#f4a235');
      ctx.fillStyle = sGrad;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  if (radius < 20 || glowStrength <= 0.08) return;
  if (palette.hasFrost || palette.hasDust) {
    const count = style === 'glass' ? 7 : 5;
    for (let i = 0; i < count; i++) {
      const baseAngle = (i / count) * Math.PI * 2;
      const orbit = baseAngle + t * (palette.hasFrost ? 0.36 : 0.25) * (i % 2 === 0 ? 1 : -0.75);
      const dist = radius * (1.16 + ((i * 37) % 10) * 0.025 + Math.sin(t * 1.8 + i) * 0.04);
      const mx = cx + Math.cos(orbit) * dist;
      const my = cy + Math.sin(orbit) * dist * 0.85;
      const alpha = 0.35 + Math.sin(t * 2.8 + i * 2.1) * 0.3;
      if (palette.hasFrost) {
        drawFourPointStar(ctx, mx, my, radius * (0.055 + (i % 2) * 0.03), '#d4fbff', alpha);
      } else {
        ctx.save();
        ctx.globalAlpha = Math.max(0.12, alpha * 0.82);
        ctx.fillStyle = '#ffb88c';
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(1.2, radius * 0.032), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
}

export function drawPlanetAmbientFront(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  style: CompanionStyle,
  timeSec: number,
  reducedMotion: boolean
): void {
  const t = reducedMotion ? 0 : timeSec;

  if (palette.hasCorona && style === 'glass' && radius >= 22) {
    for (let i = 0; i < 4; i++) {
      const phase = (t * 0.55 + i * 0.25) % 1;
      const a = i * 1.6 + t * 0.4;
      const dist = radius * (1.02 + phase * 0.32);
      ctx.save();
      ctx.globalAlpha = (1 - phase) * 0.72;
      ctx.fillStyle = '#ffe28a';
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist * 0.8 - phase * radius * 0.14,
        Math.max(1.2, radius * 0.036),
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }
  }

  if (palette.id === 'earth' && style === 'soft' && radius >= 22) {
    const floatX = cx + radius * 0.62 + Math.sin(t * 1.4) * radius * 0.04;
    const floatY = cy + radius * 0.4 + Math.cos(t * 1.8) * radius * 0.03;
    drawSoftGlow(ctx, floatX, floatY + radius * 0.04, radius * 0.32, 'rgba(18, 42, 86, 0.25)', 0.65);
    ctx.save();
    ctx.fillStyle = '#f5f9ff';
    ctx.beginPath();
    ctx.arc(floatX - radius * 0.13, floatY, radius * 0.115, 0, Math.PI * 2);
    ctx.arc(floatX, floatY - radius * 0.075, radius * 0.145, 0, Math.PI * 2);
    ctx.arc(floatX + radius * 0.15, floatY, radius * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export interface CharacterHandPose {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftRot: number;
  rightRot: number;
}

/**
 * Draw two sculpted, expressive floating character hands (mitten/paw silhouettes with
 * tucked thumbs!) that react naturally to mood, hover wave, speech rhythm, and optional
 * future mouse/window `actionTarget` coordinates — zero `shadowBlur`, pure silky motion!
 */
export function drawCharacterHands(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  style: CompanionStyle,
  emotion: CompanionEmotion,
  timeSec: number,
  handsActive: boolean,
  reducedMotion: boolean,
  layer: 'back' | 'front',
  _continuousPhase?: number,
  activeMix = handsActive ? 1 : 0,
  handPose?: CharacterHandPose,
  actionTarget?: CompanionHandTarget | null
): void {
  // Always draw expressive hands on the front layer (unless reaching behind — keep crisp & visible!)
  if (layer === 'back') return;

  const t = reducedMotion ? 0 : timeSec;
  const pose = handPose ?? {
    leftX: -1.16,
    leftY: 0.34,
    rightX: 1.16,
    rightY: 0.34,
    leftRot: -0.22,
    rightRot: 0.22,
  };

  const drawMitten = (
    offsetX: number,
    offsetY: number,
    rot: number,
    isRight: boolean
  ) => {
    const hx = cx + offsetX * radius;
    const hy = cy + offsetY * radius;
    const side = isRight ? -1 : 1; // thumb faces inward toward the planet body!
    const hScale = 1 + activeMix * 0.08;
    const rx = radius * 0.145 * hScale;
    const ry = radius * 0.18 * hScale;

    const glowColor =
      emotion === 'error'
        ? 'rgba(255, 108, 92, 0.62)'
        : emotion === 'sad'
          ? 'rgba(110, 194, 255, 0.5)'
          : isRight && activeMix > 0.2
            ? 'rgba(244, 198, 108, 0.68)'
            : palette.glow;

    // Interactive hand aura: calm crisp mitten at rest, blooms warmly on hover/click/mood!
    if (activeMix > 0.04 || emotion === 'error' || emotion === 'sad' || emotion === 'happy' || emotion === 'celebrating') {
      const handGlowAlpha =
        activeMix > 0.04 ? 0.25 + activeMix * 0.45 : emotion === 'idle' ? 0 : 0.34;
      drawSoftGlow(ctx, hx, hy, ry * 2.1, glowColor, handGlowAlpha);
    }

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(rot);

    // Optional reaching fingertip pulse ring when interacting with a target coordinate
    if (actionTarget && ((actionTarget.x >= 0 && isRight) || (actionTarget.x < 0 && !isRight))) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 206, 120, 0.75)';
      ctx.globalAlpha = 0.35 + pulse * 0.4;
      ctx.lineWidth = Math.max(1.2, radius * 0.025);
      ctx.beginPath();
      ctx.arc(0, -ry * 0.5, rx * (1.2 + pulse * 0.55), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const strokeColor =
      emotion === 'error'
        ? 'rgba(255, 140, 126, 0.9)'
        : isRight && activeMix > 0.25
          ? 'rgba(255, 228, 156, 0.95)'
          : `${palette.rim}cc`;

    if (style === 'voxel') {
      const pw = rx * 1.9;
      const ph = ry * 1.8;
      const tw = pw * 0.44;
      const th = ph * 0.48;
      const tx = side * (pw * 0.34) - tw / 2;
      const ty = -ph * 0.16;
      const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
      g.addColorStop(0, palette.light);
      g.addColorStop(1, palette.mid);
      // Outer rim stroke pass FIRST so palm & thumb fuse into one seamless silhouette!
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(2.0, radius * 0.048);
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph / 2, pw, ph, pw * 0.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, tw * 0.36);
      ctx.stroke();
      // Clean interior fill pass seamlessly covers inner seam
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph / 2, pw, ph, pw * 0.3);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, tw * 0.36);
      ctx.fill();
    } else if (style === 'glass') {
      const g = ctx.createRadialGradient(-rx * 0.3, -ry * 0.35, rx * 0.08, 0, 0, ry * 1.2);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      g.addColorStop(0.55, `${palette.light}e8`);
      g.addColorStop(1, `${palette.dark}e6`);
      // Seamless fused hand contour: stroke both behind, fill both cleanly on top!
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(2.2, radius * 0.048);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * rx * 0.72, -ry * 0.08, rx * 0.48, ry * 0.52, side * -0.42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(side * rx * 0.72, -ry * 0.08, rx * 0.48, ry * 0.52, side * -0.42, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const g = ctx.createRadialGradient(-rx * 0.25, -ry * 0.32, rx * 0.1, 0, 0, ry * 1.2);
      g.addColorStop(0, palette.light);
      g.addColorStop(1, palette.mid);
      if (activeMix > 0.12 || emotion === 'error') {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(2.0, radius * 0.042);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(side * rx * 0.72, -ry * 0.06, rx * 0.48, ry * 0.52, side * -0.42, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(side * rx * 0.72, -ry * 0.06, rx * 0.48, ry * 0.52, side * -0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp warm gleaming specular highlight on each hand
    ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.28, -ry * 0.34, Math.max(1.0, rx * 0.26), Math.max(0.9, ry * 0.16), -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  drawMitten(pose.leftX, pose.leftY, pose.leftRot, false);
  drawMitten(pose.rightX, pose.rightY, pose.rightRot, true);
}

/** Backward-compatible alias for any callers importing `drawOrbitingHands`. */
export const drawOrbitingHands = drawCharacterHands;
