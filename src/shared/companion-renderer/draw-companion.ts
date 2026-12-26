/**
 * Lightweight 60fps Canvas2D 3-Style Companion Renderer
 *
 * Implements all 3 user-selected styles across all 10 Solar System bodies:
 *  - `voxel`: Refined, softer beveled micro-voxel look (NOT overly chunky/jagged!)
 *             inspired by Sanad & Claude Code with floating solar pixel rays.
 *  - `glass`: Luminous smoked-crystal orb with recessed dark optical visor, glowing
 *             level capsule eyes, and live per-planet ambient effects (Earth drifting
 *             clouds + aurora, Sun pulsing flares, Neptune frost crystals, etc.).
 *  - `soft`:  Upgraded silky matte vinyl/cloud aesthetic with springy squash-and-stretch.
 *
 * @module shared/companion-renderer/draw-companion
 */

import type { CharacterId } from '../characters/catalog';
import type { CompanionEmotion, CompanionStyle } from '../types';
import {
  computeAutoBlink,
  drawCharacterHands,
  drawEmotionAccents,
  drawPlanetAmbientBehind,
  drawPlanetAmbientFront,
  drawSymmetricalEyes,
  toZeroAlpha,
  type CharacterHandPose,
  type CompanionHandTarget,
} from './eyes-and-fx';
import { getPlanetPalette, type PlanetVisualPalette } from './planet-palettes';
import { drawVoxelSprite } from './voxel-sprites';

export interface DrawCompanionParams {
  ctx: CanvasRenderingContext2D;
  characterId: CharacterId;
  style: CompanionStyle;
  emotion?: CompanionEmotion;
  width: number;
  height: number;
  timeSec: number;
  gazeX?: number;
  gazeY?: number;
  audioAmplitude?: number;
  reducedMotion?: boolean;
  /** Radius multiplier relative to min(width, height) / 2. Default 0.56 leaves room for rings/FX. */
  radiusRatio?: number;
  /** Optional adorable detached floating hands (great for desktop companion interactivity). */
  showHands?: boolean;
  /** Subtle golden glow highlight when the user hovers the companion or hand trigger. */
  handsActive?: boolean;
  /** Continuous phase accumulator for silky hand orbiting with zero snaps on mood change. */
  handPhase?: number;
  /** Continuous breathing phase accumulator. */
  bobPhase?: number;
  /** Smoothed tilt angle in radians (e.g. curious tilt, joyful sway). */
  tiltRad?: number;
  /** Smoothed 0..1 hover/active blend for hands. */
  activeMix?: number;
  /** Sculpted expressive floating hand coordinates (from CompanionMotionState). */
  handPose?: CharacterHandPose;
  /** Optional future-ready target coordinate for hand pointing/clicking/grabbing. */
  actionTarget?: CompanionHandTarget | null;
}

function drawRingHalf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  style: CompanionStyle,
  frontHalf: boolean
): void {
  if (!palette.hasRing || !palette.ringColor) return;
  const tilt = palette.ringTiltRad ?? -0.26;
  const outerR = radius * (palette.ringOuterScale ?? 1.62);
  const innerR = radius * (palette.ringInnerScale ?? 1.2);
  const midR = (outerR + innerR) / 2;
  const ringStroke = Math.max(2, (outerR - innerR) * (style === 'glass' ? 0.86 : 0.96));
  const yScale = 0.34;
  const startA = frontHalf ? 0 : Math.PI;
  const endA = frontHalf ? Math.PI : Math.PI * 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);

  if (style === 'voxel') {
    // Kept as safe fallback when non-sprite ring renders
    const steps = 32;
    const stepSize = Math.max(2, radius * (palette.id === 'saturn' ? 0.11 : 0.075));
    for (let i = 0; i <= steps; i++) {
      const a = startA + (i / steps) * Math.PI;
      const rx = Math.cos(a) * midR;
      const ry = Math.sin(a) * midR * yScale;
      const shade = 0.72 + Math.cos(a - 0.5) * 0.25;
      ctx.globalAlpha = Math.max(0.45, Math.min(1, shade));
      ctx.fillStyle = i % 3 === 0 ? palette.ringRim ?? palette.ringColor : palette.ringColor;
      ctx.beginPath();
      ctx.roundRect(rx - stepSize * 0.58, ry - stepSize * 0.42, stepSize * 1.16, stepSize * 0.84, stepSize * 0.2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, midR, midR * yScale, 0, startA, endA);
    ctx.lineWidth = ringStroke;
    ctx.lineCap = 'round';
    ctx.strokeStyle = style === 'glass' ? `${palette.ringColor}9e` : palette.ringColor;
    ctx.stroke();

    // Subtle crisp inner highlight line on Saturn/Uranus rings
    ctx.beginPath();
    ctx.ellipse(0, 0, midR * 1.03, midR * yScale * 1.03, 0, startA, endA);
    ctx.lineWidth = Math.max(1, ringStroke * 0.24);
    ctx.strokeStyle = style === 'glass' ? 'rgba(255,255,255,0.62)' : palette.ringRim ?? '#fff6de';
    ctx.stroke();
  }
  ctx.restore();
}

function drawSurfaceFeatures(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  timeSec: number,
  enhancedGlass: boolean,
  reducedMotion: boolean
): void {
  const t = reducedMotion ? 0 : timeSec;

  if (palette.hasContinents) {
    // Organic stylized continents framed cleanly around the face center (zero awkward ovals!)
    ctx.save();
    const landGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    landGrad.addColorStop(0, '#6ed88f');
    landGrad.addColorStop(0.55, '#47b873');
    landGrad.addColorStop(1, '#2b8a5a');
    ctx.fillStyle = landGrad;

    // Western landmass (stylized Americas silhouette along left rim)
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.92, cy - radius * 0.56);
    ctx.bezierCurveTo(cx - radius * 0.55, cy - radius * 0.62, cx - radius * 0.36, cy - radius * 0.34, cx - radius * 0.44, cy - radius * 0.14);
    ctx.bezierCurveTo(cx - radius * 0.52, cy + radius * 0.04, cx - radius * 0.66, cy + radius * 0.16, cx - radius * 0.54, cy + radius * 0.36);
    ctx.bezierCurveTo(cx - radius * 0.44, cy + radius * 0.54, cx - radius * 0.6, cy + radius * 0.72, cx - radius * 0.78, cy + radius * 0.68);
    ctx.lineTo(cx - radius * 1.05, cy + radius * 0.2);
    ctx.closePath();
    ctx.fill();

    // Eastern landmass (stylized Eurasia/Africa silhouette hugging upper-right)
    ctx.beginPath();
    ctx.moveTo(cx + radius * 0.26, cy - radius * 0.76);
    ctx.bezierCurveTo(cx + radius * 0.56, cy - radius * 0.8, cx + radius * 0.9, cy - radius * 0.56, cx + radius * 0.98, cy - radius * 0.24);
    ctx.bezierCurveTo(cx + radius * 0.92, cy + radius * 0.06, cx + radius * 0.72, cy + radius * 0.24, cx + radius * 0.62, cy + radius * 0.46);
    ctx.bezierCurveTo(cx + radius * 0.52, cy + radius * 0.6, cx + radius * 0.38, cy + radius * 0.52, cx + radius * 0.42, cy + radius * 0.3);
    ctx.bezierCurveTo(cx + radius * 0.46, cy + radius * 0.06, cx + radius * 0.34, cy - radius * 0.16, cx + radius * 0.24, cy - radius * 0.34);
    ctx.bezierCurveTo(cx + radius * 0.14, cy - radius * 0.5, cx + radius * 0.14, cy - radius * 0.68, cx + radius * 0.26, cy - radius * 0.76);
    ctx.closePath();
    ctx.fill();

    // Subtle island speck bottom-right
    ctx.beginPath();
    ctx.ellipse(cx + radius * 0.76, cy + radius * 0.62, radius * 0.14, radius * 0.09, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // Polar ice cap ribbon
    ctx.fillStyle = 'rgba(242, 249, 255, 0.58)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - radius * 0.94, radius * 0.62, radius * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft drifting translucent cloud wisps (framed cleanly outside the visor center)
    if (palette.hasClouds) {
      const cloudDefs = enhancedGlass
        ? [
            { y: -0.62, w: 0.42, h: 0.075, speed: 0.085, off: 0.1 },
            { y: -0.44, w: 0.3, h: 0.055, speed: 0.065, off: 0.95 },
            { y: 0.52, w: 0.44, h: 0.08, speed: 0.075, off: 0.55 },
            { y: 0.72, w: 0.34, h: 0.06, speed: 0.055, off: 1.3 },
          ]
        : [
            { y: -0.58, w: 0.36, h: 0.068, speed: 0.065, off: 0.2 },
            { y: 0.6, w: 0.32, h: 0.062, speed: 0.05, off: 1.05 },
          ];
      ctx.save();
      for (const cd of cloudDefs) {
        const wrap = (((t * cd.speed + cd.off) % 2.1) - 1.05) * radius * 1.25;
        ctx.fillStyle = enhancedGlass ? 'rgba(245, 252, 255, 0.36)' : 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.ellipse(cx + wrap, cy + radius * cd.y, radius * cd.w, radius * cd.h, -0.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle north polar aurora shimmer in Glass mode
    if (enhancedGlass && palette.hasAurora) {
      ctx.save();
      const aGrad = ctx.createLinearGradient(cx - radius * 0.6, cy - radius * 0.72, cx + radius * 0.6, cy - radius * 0.55);
      aGrad.addColorStop(0, 'rgba(92, 255, 212, 0)');
      aGrad.addColorStop(0.5, `rgba(92, 255, 212, ${0.22 + Math.sin(t * 2.2) * 0.12})`);
      aGrad.addColorStop(1, 'rgba(116, 204, 255, 0)');
      ctx.strokeStyle = aGrad;
      ctx.lineWidth = Math.max(2, radius * 0.08);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy - radius * 0.05, radius * 0.82, Math.PI * 1.24, Math.PI * 1.76);
      ctx.stroke();
      ctx.restore();
    }
  } else if (palette.hasBands) {
    const bandY = [-0.55, -0.22, 0.18, 0.5, 0.75];
    ctx.save();
    for (let i = 0; i < bandY.length; i++) {
      const drift = enhancedGlass ? Math.sin(t * 0.9 + i) * radius * 0.05 : 0;
      ctx.fillStyle = i % 2 === 0 ? `${palette.detailA}78` : `${palette.detailB}48`;
      ctx.beginPath();
      ctx.ellipse(cx + drift, cy + radius * bandY[i], radius * 1.15, radius * (0.14 + (i % 2) * 0.04), -0.04, 0, Math.PI * 2);
      ctx.fill();
    }
    if (palette.hasRedSpot) {
      ctx.fillStyle = palette.detailB;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(cx + radius * 0.34, cy + radius * 0.42, radius * 0.19, radius * 0.11, -0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (palette.hasSwirls) {
    ctx.save();
    const count = enhancedGlass ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const wave = Math.sin(t * 1.1 + i * 1.6) * radius * 0.06;
      ctx.strokeStyle = i % 2 === 0 ? `${palette.detailA}70` : `${palette.rim}44`;
      ctx.lineWidth = Math.max(2, radius * (0.12 - i * 0.015));
      ctx.lineCap = 'round';
      const yy = cy + radius * (-0.42 + i * 0.34);
      ctx.beginPath();
      ctx.moveTo(cx - radius * 1.05, yy + wave);
      ctx.quadraticCurveTo(cx, yy - wave * 1.2 + radius * 0.14, cx + radius * 1.05, yy + wave);
      ctx.stroke();
    }
    ctx.restore();
  } else if (palette.hasCraters) {
    const craters = [
      { x: -0.46, y: -0.34, r: 0.15 },
      { x: 0.48, y: -0.26, r: 0.12 },
      { x: -0.42, y: 0.48, r: 0.18 },
      { x: 0.44, y: 0.44, r: 0.13 },
      { x: 0.08, y: -0.62, r: 0.11 },
    ];
    ctx.save();
    for (const c of craters) {
      ctx.fillStyle = `${palette.detailA}66`;
      ctx.beginPath();
      ctx.arc(cx + radius * c.x, cy + radius * c.y, radius * c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `${palette.detailB}44`;
      ctx.lineWidth = Math.max(1, radius * 0.02);
      ctx.stroke();
    }
    ctx.restore();
  } else if (palette.hasCorona) {
    // Rich shimmering internal plasma cells on Sun
    ctx.save();
    const cells = enhancedGlass ? 7 : 4;
    for (let i = 0; i < cells; i++) {
      const px = cx + Math.cos(t * 0.65 + i * 1.4) * radius * (0.25 + (i % 3) * 0.16);
      const py = cy + Math.sin(t * 0.8 + i * 1.9) * radius * (0.22 + (i % 2) * 0.18);
      const pr = radius * (0.24 + Math.sin(t * 2 + i) * 0.06);
      const pGrad = ctx.createRadialGradient(px, py, 0, px, py, pr);
      pGrad.addColorStop(0, 'rgba(255, 246, 188, 0.44)');
      pGrad.addColorStop(1, 'rgba(255, 162, 42, 0)');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawGlassBody(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  timeSec: number,
  reducedMotion: boolean,
  glowStrength = 0
): void {
  // Interactive outer luminous halo — quiet at rest, blooms brightly on user hover/action/mood!
  if (glowStrength > 0.02) {
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius * 1.48);
    halo.addColorStop(0, palette.glow);
    halo.addColorStop(1, toZeroAlpha(palette.glow));
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, glowStrength));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  // Clip sphere interior
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  // Internal deep crystal sphere gradient
  const baseGrad = ctx.createRadialGradient(
    cx - radius * 0.32,
    cy - radius * 0.36,
    radius * 0.08,
    cx + radius * 0.12,
    cy + radius * 0.16,
    radius * 1.25
  );
  baseGrad.addColorStop(0, palette.light);
  baseGrad.addColorStop(0.54, palette.mid);
  baseGrad.addColorStop(1, palette.dark);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Rich enhanced planet-specific surface/atmospheric motion
  drawSurfaceFeatures(ctx, cx, cy, radius, palette, timeSec, true, reducedMotion);

  // Internal frosted glass Fresnel shading + dark bottom depth
  const shade = ctx.createRadialGradient(cx - radius * 0.18, cy - radius * 0.22, radius * 0.42, cx, cy, radius * 1.02);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0)');
  shade.addColorStop(0.75, 'rgba(8, 12, 24, 0.12)');
  shade.addColorStop(1, 'rgba(4, 7, 16, 0.48)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Crisp glossy curved top-left glass specular reflection
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx - radius * 0.3, cy - radius * 0.56, radius * 0.44, radius * 0.16, -0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Razor-crisp crystal rim outline
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = `${palette.rim}99`;
  ctx.lineWidth = Math.max(1.2, radius * 0.032);
  ctx.stroke();
  ctx.restore();
}

function drawSoftBody(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  timeSec: number,
  reducedMotion: boolean,
  glowStrength = 0
): void {
  // Interactive outer halo — quiet at rest, softly blooms on user hover/action/mood!
  if (glowStrength > 0.02) {
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.5, cx, cy, radius * 1.32);
    const softHaloColor = palette.glow.replace(/0\.\d+\)/, '0.32)');
    halo.addColorStop(0, softHaloColor);
    halo.addColorStop(1, toZeroAlpha(softHaloColor));
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, glowStrength));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  // Silky matte vinyl multi-stop sphere gradient
  const grad = ctx.createRadialGradient(
    cx - radius * 0.34,
    cy - radius * 0.36,
    radius * 0.06,
    cx + radius * 0.08,
    cy + radius * 0.16,
    radius * 1.24
  );
  grad.addColorStop(0, palette.light);
  grad.addColorStop(0.62, palette.mid);
  grad.addColorStop(1, palette.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  drawSurfaceFeatures(ctx, cx, cy, radius, palette, timeSec, false, reducedMotion);

  // Subtle soft velvet bounce rim light from lower-right
  const bounce = ctx.createRadialGradient(cx + radius * 0.36, cy + radius * 0.52, radius * 0.1, cx, cy, radius * 1.05);
  bounce.addColorStop(0, `${palette.rim}33`);
  bounce.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bounce;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Soft matte diffused highlight patch
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.beginPath();
  ctx.ellipse(cx - radius * 0.28, cy - radius * 0.54, radius * 0.32, radius * 0.13, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawVoxelEmotionOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PlanetVisualPalette,
  emotion: CompanionEmotion,
  timeSec: number,
  audioAmplitude: number,
  reducedMotion: boolean,
  glowStrength: number
): void {
  drawEmotionAccents(ctx, cx, cy, radius, palette, 'voxel', emotion, timeSec, audioAmplitude, reducedMotion, glowStrength);
}

/**
 * Main stateless draw entry point — renders any of the 10 planets in any of the 3 styles.
 */
export function drawCompanion(params: DrawCompanionParams): void {
  const {
    ctx,
    characterId,
    style,
    emotion = 'idle',
    width,
    height,
    timeSec,
    gazeX = 0,
    gazeY = 0,
    audioAmplitude = 0,
    reducedMotion = false,
    radiusRatio = 0.54,
    showHands = false,
    handsActive = false,
    handPhase,
    bobPhase,
    tiltRad = 0,
    activeMix,
    handPose,
    actionTarget,
  } = params;

  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return;

  const palette = getPlanetPalette(characterId);
  const baseRadius = Math.max(8, (Math.min(width, height) / 2) * radiusRatio);
  const t = reducedMotion ? 0 : timeSec;

  // Lightweight silky spring breathing + joyful bounce + squash-and-stretch (continuous phase prevents jumps!)
  const phase = typeof bobPhase === 'number' ? bobPhase : t * (emotion === 'celebrating' ? 3.8 : emotion === 'sleepy' ? 0.9 : 1.9);
  const bobAmp =
    reducedMotion
      ? 0
      : emotion === 'celebrating'
        ? baseRadius * 0.088
        : emotion === 'happy'
          ? baseRadius * 0.058
          : emotion === 'error'
            ? baseRadius * 0.028
            : baseRadius * 0.036;
  const bobY = Math.sin(phase) * bobAmp;
  const shakeX = emotion === 'error' && !reducedMotion ? Math.sin(t * 24) * baseRadius * 0.032 : 0;

  const breathWave = reducedMotion ? 0 : Math.sin(phase);
  const squashAmt =
    style === 'soft'
      ? emotion === 'celebrating'
        ? 0.068
        : 0.03
      : style === 'voxel'
        ? 0.022
        : 0.016;
  const scaleX = 1 - breathWave * squashAmt + (emotion === 'speaking' ? audioAmplitude * 0.035 : 0);
  const scaleY = 1 + breathWave * squashAmt + (emotion === 'speaking' ? audioAmplitude * 0.035 : 0);

  const cx = width / 2 + shakeX;
  const cy = height / 2 + bobY;

  // Interactive glow gate: calm & clean when resting idle on desktop; smoothly blooms on hover/click/mood!
  const emotionalEnergy =
    emotion === 'idle' || emotion === 'sleepy' || emotion === 'focused' ? 0 : 0.92;
  const interactionMix = typeof activeMix === 'number' ? activeMix : handsActive ? 1 : 0;
  const glowStrength = Math.max(0, Math.min(1, Math.max(interactionMix, emotionalEnergy)));

  ctx.save();
  ctx.translate(cx, cy);
  if (tiltRad !== 0) ctx.rotate(tiltRad);
  ctx.scale(scaleX, scaleY);
  ctx.translate(-cx, -cy);

  // Layer 1: Planet-specific ambient FX behind body (Glass/Soft solar flares, frost motes react to interaction!)
  if (style !== 'voxel' || !palette.hasCorona) {
    drawPlanetAmbientBehind(ctx, cx, cy, baseRadius, palette, style, t, reducedMotion, glowStrength);
  }

  // Layer 2: Back half of planetary rings (Glass & Soft only; voxel draws true integrated 3D rings!)
  if (style !== 'voxel') {
    drawRingHalf(ctx, cx, cy, baseRadius, palette, style, false);
  }

  // Layer 3: Main body rendered in chosen style
  let voxelSpriteDrawn = false;
  if (style === 'voxel') {
    voxelSpriteDrawn = drawVoxelSprite(ctx, palette.id, cx, cy, baseRadius, palette.glow, t, reducedMotion, glowStrength);
    if (!voxelSpriteDrawn) {
      drawSoftBody(ctx, cx, cy, baseRadius, palette, t, reducedMotion, glowStrength);
    }
  } else if (style === 'glass') {
    drawGlassBody(ctx, cx, cy, baseRadius, palette, t, reducedMotion, glowStrength);
  } else {
    drawSoftBody(ctx, cx, cy, baseRadius, palette, t, reducedMotion, glowStrength);
  }

  // Layer 4: Front half of planetary rings (Glass & Soft only)
  if (style !== 'voxel') {
    drawRingHalf(ctx, cx, cy, baseRadius, palette, style, true);
  }

  // Layer 5: Symmetrical strictly level eyes + emotion cues
  // Note: authentic MagicaVoxel sprites already carry crisp level baked eyes & rosy cheeks!
  // Overlay live emotion cue accents (thinking dots, sparkles, speaking ring, sleepy stars) cleanly around the sprite.
  const seed = palette.id.charCodeAt(0) + palette.id.length * 1.7;
  const blink = computeAutoBlink(t, seed, reducedMotion);
  if (!voxelSpriteDrawn) {
    drawSymmetricalEyes({
      ctx,
      cx,
      cy,
      radius: baseRadius,
      palette,
      style,
      emotion,
      timeSec: t,
      blinkAmount: blink,
      gazeX,
      gazeY,
      audioAmplitude,
      reducedMotion,
      glowStrength,
    });
  } else if (baseRadius >= 18) {
    drawVoxelEmotionOverlay(ctx, cx, cy, baseRadius, palette, emotion, t, audioAmplitude, reducedMotion, glowStrength);
  }

  // Layer 6: Foreground FX (floating Earth cloud, Glass Sun embers)
  drawPlanetAmbientFront(ctx, cx, cy, baseRadius, palette, style, t, reducedMotion);

  // Layer 7: Expressive sculpted floating character hands reacting naturally to emotion & actions!
  if (showHands) {
    drawCharacterHands(
      ctx,
      cx,
      cy,
      baseRadius,
      palette,
      style,
      emotion,
      t,
      handsActive,
      reducedMotion,
      'front',
      handPhase,
      activeMix,
      handPose,
      actionTarget
    );
  }

  ctx.restore();
}
