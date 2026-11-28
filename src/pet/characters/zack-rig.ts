/**
 * Celestial Character Rig — Layered 2.5D PixiJS character builder supporting
 * Zack and the Solar System cast (Sun, Moon, Earth, Mars).
 *
 * @module pet/characters/zack-rig
 */

import { Container, Graphics } from 'pixi.js';
import { getCharacterProfile, type CharacterId, type CharacterProfile } from '../../shared/characters/catalog';
import type { CharacterState, InteractionMode } from '../../shared/types';

export type MouthExpression = 'smile' | 'talk' | 'open' | 'sad' | 'sleep';
export type EyeExpression = 'normal' | 'happy' | 'sleep' | 'curious' | 'sad';

export interface ZackRig {
  characterId: CharacterId;
  profile: CharacterProfile;
  root: Container;
  aura: Graphics;
  solarRays: Graphics;
  ringBack: Graphics;
  ringFront: Graphics;
  body: Graphics;
  leftEye: Container;
  rightEye: Container;
  leftEyeOpen: Graphics;
  rightEyeOpen: Graphics;
  leftEyeHappy: Graphics;
  rightEyeHappy: Graphics;
  leftCheek: Graphics;
  rightCheek: Graphics;
  mouth: Graphics;
  moon: Graphics;
  backOrbitLayer: Container;
  frontOrbitLayer: Container;
  sparkles: Graphics[];
  lastMouthKey: string;
}

function drawEyeOpen(g: Graphics): void {
  g.circle(0, 0, 8.5).fill({ color: 0xffffff });
  g.circle(0, 0.5, 5.2).fill({ color: 0x161838 });
  g.circle(2.2, -2, 2.2).fill({ color: 0xffffff });
  g.circle(-2, 2, 1).fill({ color: 0xffffff, alpha: 0.7 });
}

function drawEyeArc(g: Graphics): void {
  g.arc(0, 2, 7, Math.PI + 0.35, -0.35).stroke({ color: 0x161838, width: 2.6, cap: 'round' });
}

function drawMouthShape(
  g: Graphics,
  expr: MouthExpression,
  talkPhase: number,
  amplitude?: number
): void {
  g.clear();
  switch (expr) {
    case 'smile':
      g.arc(0, 0, 9, 0.15, Math.PI - 0.15).stroke({ color: 0x1e2246, width: 2.3, cap: 'round' });
      break;
    case 'talk': {
      const openness =
        typeof amplitude === 'number'
          ? 2 + Math.min(Math.max(amplitude, 0), 1) * 7.5
          : 3 + Math.abs(Math.sin(talkPhase)) * 5.5;
      g.ellipse(0, 2, 7, openness)
        .fill({ color: 0x1e2246 })
        .stroke({ color: 0x141736, width: 1.5 });
      g.ellipse(0, 2 + openness * 0.4, 4, Math.max(1.2, openness * 0.4)).fill({
        color: 0xff7b9c,
        alpha: 0.85,
      });
      break;
    }
    case 'open':
      g.circle(0, 2, 4.8).fill({ color: 0x1e2246 });
      break;
    case 'sad':
      g.arc(0, 8, 8, Math.PI + 0.3, -0.3).stroke({ color: 0x1e2246, width: 2.2, cap: 'round' });
      break;
    case 'sleep':
      g.circle(0, 3, 2.8).fill({ color: 0x1e2246, alpha: 0.85 });
      break;
  }
}

function drawCelestialBody(g: Graphics, profile: CharacterProfile): void {
  const { visual } = profile;
  g.circle(0, 0, 44).fill({ color: visual.primaryColor });
  g.circle(-4, -4, 39).fill({ color: visual.secondaryColor });

  if (profile.id === 'zack') {
    g.roundRect(-36, -18, 72, 7, 3.5).fill({ color: 0x99dcff, alpha: 0.25 });
    g.roundRect(-38, 8, 74, 6, 3).fill({ color: 0x3b7ae0, alpha: 0.25 });
  }

  if (visual.hasContinents) {
    // Stylized Earth landmasses & polar cap
    g.ellipse(-18, -10, 12, 9).fill({ color: visual.accentColor, alpha: 0.78 });
    g.ellipse(16, 12, 13, 10).fill({ color: visual.accentColor, alpha: 0.75 });
    g.ellipse(18, -22, 9, 5).fill({ color: visual.accentColor, alpha: 0.65 });
    g.ellipse(0, -39, 14, 4).fill({ color: 0xffffff, alpha: 0.55 });
  }

  if (visual.hasCraters) {
    g.circle(20, -14, 5.5).fill({ color: 0x000000, alpha: 0.14 });
    g.circle(-22, 16, 4.5).fill({ color: 0x000000, alpha: 0.12 });
    if (profile.id === 'moon') {
      g.circle(-8, 25, 6).fill({ color: 0x000000, alpha: 0.13 });
      g.circle(12, 20, 3.5).fill({ color: 0x000000, alpha: 0.12 });
    }
    if (profile.id === 'mars') {
      // Polar cap for Mars
      g.ellipse(0, -39, 12, 3.5).fill({ color: 0xfff8e7, alpha: 0.65 });
    }
  }

  // Specular highlight
  g.circle(-14, -15, 16).fill({ color: 0xfffdf0, alpha: 0.22 });
}

function drawSolarRays(g: Graphics, color: number): void {
  const rayCount = 12;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    const x1 = Math.cos(a) * 47;
    const y1 = Math.sin(a) * 47;
    const x2 = Math.cos(a) * 57;
    const y2 = Math.sin(a) * 57;
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ color, width: 3.2, cap: 'round', alpha: 0.85 });
  }
}

function drawBackRing(g: Graphics, color: number): void {
  g.moveTo(-68, 0);
  g.bezierCurveTo(-68, -19, 68, -19, 68, 0);
  g.stroke({ color, width: 4.5, alpha: 0.6 });
  g.moveTo(-60, 0);
  g.bezierCurveTo(-60, -15, 60, -15, 60, 0);
  g.stroke({ color: 0xffe994, width: 2, alpha: 0.4 });
}

function drawFrontRing(g: Graphics, color: number): void {
  g.moveTo(-68, 0);
  g.bezierCurveTo(-68, 19, 68, 19, 68, 0);
  g.stroke({ color, width: 5, alpha: 0.88 });
  g.moveTo(-60, 0);
  g.bezierCurveTo(-60, 15, 60, 15, 60, 0);
  g.stroke({ color: 0xfff0a8, width: 2.2, alpha: 0.55 });
}

/**
 * Create a layered 2.5D celestial rig for any character in `CHARACTER_CATALOG`.
 */
export function createCharacterRig(characterId: CharacterId = 'zack'): ZackRig {
  const profile = getCharacterProfile(characterId);
  const root = new Container();

  const aura = new Graphics();
  aura.circle(0, 0, 58).fill({ color: profile.visual.auraColor, alpha: 0.16 });
  root.addChild(aura);

  const solarRays = new Graphics();
  if (profile.visual.hasSolarRays) {
    drawSolarRays(solarRays, profile.visual.accentColor);
  }
  solarRays.visible = profile.visual.hasSolarRays;
  root.addChild(solarRays);

  const backOrbitLayer = new Container();
  root.addChild(backOrbitLayer);

  const ringBack = new Graphics();
  if (profile.visual.hasRing) {
    drawBackRing(ringBack, profile.visual.accentColor);
  }
  ringBack.visible = profile.visual.hasRing;
  ringBack.y = 4;
  ringBack.rotation = -0.14;
  root.addChild(ringBack);

  const body = new Graphics();
  drawCelestialBody(body, profile);
  root.addChild(body);

  // Eyes
  const leftEye = new Container();
  leftEye.x = -17;
  leftEye.y = -9;
  const leftEyeOpen = new Graphics();
  drawEyeOpen(leftEyeOpen);
  const leftEyeHappy = new Graphics();
  drawEyeArc(leftEyeHappy);
  leftEyeHappy.visible = false;
  leftEye.addChild(leftEyeOpen, leftEyeHappy);

  const rightEye = new Container();
  rightEye.x = 17;
  rightEye.y = -9;
  const rightEyeOpen = new Graphics();
  drawEyeOpen(rightEyeOpen);
  const rightEyeHappy = new Graphics();
  drawEyeArc(rightEyeHappy);
  rightEyeHappy.visible = false;
  rightEye.addChild(rightEyeOpen, rightEyeHappy);

  root.addChild(leftEye, rightEye);

  // Cheeks
  const leftCheek = new Graphics();
  leftCheek.x = -27;
  leftCheek.y = 3;
  leftCheek.ellipse(0, 0, 7, 4.5).fill({ color: 0xff8fa3, alpha: 0.4 });

  const rightCheek = new Graphics();
  rightCheek.x = 27;
  rightCheek.y = 3;
  rightCheek.ellipse(0, 0, 7, 4.5).fill({ color: 0xff8fa3, alpha: 0.4 });
  root.addChild(leftCheek, rightCheek);

  // Mouth
  const mouth = new Graphics();
  mouth.x = 0;
  mouth.y = 11;
  drawMouthShape(mouth, 'smile', 0);
  root.addChild(mouth);

  // Front ring
  const ringFront = new Graphics();
  if (profile.visual.hasRing) {
    drawFrontRing(ringFront, profile.visual.accentColor);
  }
  ringFront.visible = profile.visual.hasRing;
  ringFront.y = 4;
  ringFront.rotation = -0.14;
  root.addChild(ringFront);

  const frontOrbitLayer = new Container();
  root.addChild(frontOrbitLayer);

  const moon = new Graphics();
  moon.circle(0, 0, 6.5).fill({ color: 0xfff6d6 });
  moon.circle(-1.5, -1.5, 2.2).fill({ color: 0xdccaa0, alpha: 0.65 });
  moon.visible = profile.visual.hasMoon;
  frontOrbitLayer.addChild(moon);

  const sparkles: Graphics[] = [];
  for (let i = 0; i < 3; i++) {
    const star = new Graphics();
    star.moveTo(0, -5).lineTo(1.5, -1.5).lineTo(5, 0).lineTo(1.5, 1.5)
      .lineTo(0, 5).lineTo(-1.5, 1.5).lineTo(-5, 0).lineTo(-1.5, -1.5).closePath()
      .fill({ color: profile.visual.accentColor });
    star.visible = false;
    root.addChild(star);
    sparkles.push(star);
  }

  return {
    characterId: profile.id,
    profile,
    root,
    aura,
    solarRays,
    ringBack,
    ringFront,
    body,
    leftEye,
    rightEye,
    leftEyeOpen,
    rightEyeOpen,
    leftEyeHappy,
    rightEyeHappy,
    leftCheek,
    rightCheek,
    mouth,
    moon,
    backOrbitLayer,
    frontOrbitLayer,
    sparkles,
    lastMouthKey: 'smile',
  };
}

export function createZackRig(): ZackRig {
  return createCharacterRig('zack');
}

export function updateZackRig(
  rig: ZackRig,
  params: {
    baseX: number;
    baseY: number;
    state: CharacterState;
    mode: InteractionMode;
    time: number;
    reducedMotion: boolean;
    lipSyncAmplitude?: number;
  }
): void {
  const { baseX, baseY, state, mode, time, reducedMotion, lipSyncAmplitude } = params;
  const isCalmMode = mode === 'focus' || mode === 'quiet';
  const charMotionScale = rig.characterId === 'moon' ? 0.65 : rig.characterId === 'sun' ? 1.1 : 1;
  const motionFactor = (reducedMotion ? 0.15 : isCalmMode ? 0.45 : 1) * charMotionScale;

  rig.root.x = baseX;

  let targetY = baseY;
  let targetRot = 0;
  let scaleX = 1;
  let scaleY = 1;
  let eyeY = -9;
  let eyeScaleY = 1;
  let eyeExpr: EyeExpression = 'normal';
  let mouthExpr: MouthExpression = 'smile';
  let auraAlpha = 0.16;
  let auraTint = rig.profile.visual.auraColor;
  let showSparkles = false;

  switch (state) {
    case 'idle':
    case 'listening':
      targetY = baseY + Math.sin(time * 2) * 5 * motionFactor;
      auraAlpha = state === 'listening' ? 0.25 : 0.15;
      break;

    case 'thinking':
      targetY = baseY + Math.sin(time * 4) * 3 * motionFactor;
      eyeY = -12.5;
      mouthExpr = 'open';
      auraTint = 0x9b72ff;
      auraAlpha = 0.22 + Math.sin(time * 5) * 0.06;
      showSparkles = !isCalmMode;
      break;

    case 'talking':
      targetY = baseY + Math.sin(time * 3) * 3 * motionFactor;
      mouthExpr = 'talk';
      auraAlpha = 0.22;
      break;

    case 'happy':
    case 'excited':
      targetY = baseY + Math.abs(Math.sin(time * 6)) * -13 * motionFactor;
      scaleX = 1 + Math.sin(time * 8) * 0.05 * motionFactor;
      scaleY = 1 + Math.cos(time * 8) * 0.05 * motionFactor;
      eyeExpr = 'happy';
      auraTint = rig.profile.visual.accentColor;
      auraAlpha = 0.26;
      showSparkles = mode !== 'quiet' && mode !== 'focus';
      break;

    case 'curious':
      targetY = baseY + Math.sin(time * 2.5) * 4 * motionFactor;
      targetRot = 0.14 * motionFactor;
      eyeY = -11;
      eyeScaleY = 1.15;
      mouthExpr = 'open';
      auraTint = 0x5eead4;
      break;

    case 'sad':
      targetY = baseY + 8;
      targetRot = Math.sin(time) * 0.025 * motionFactor;
      eyeY = -6;
      mouthExpr = 'sad';
      auraTint = 0x64748b;
      auraAlpha = 0.1;
      break;

    case 'sleeping':
      targetY = baseY + Math.sin(time * 1.2) * 2.5 * motionFactor;
      eyeExpr = 'sleep';
      mouthExpr = 'sleep';
      auraTint = 0x6366f1;
      auraAlpha = 0.09;
      break;

    case 'dragging':
      scaleX = 1.08;
      scaleY = 0.92;
      mouthExpr = 'open';
      auraAlpha = 0.26;
      break;
  }

  rig.root.y = targetY;
  rig.root.rotation = targetRot;
  rig.root.scale.set(scaleX, scaleY);

  rig.aura.tint = auraTint;
  rig.aura.alpha = auraAlpha;

  if (rig.solarRays.visible) {
    rig.solarRays.rotation = reducedMotion ? 0 : time * 0.35;
  }

  if (rig.ringBack.visible) {
    const ringAngle = -0.14 + Math.sin(time * 1.3) * 0.05 * motionFactor;
    rig.ringBack.rotation = ringAngle;
    rig.ringFront.rotation = ringAngle;
  }

  if (rig.moon.visible) {
    const orbitSpeed = state === 'excited' ? 2.6 : 0.95;
    const angle = time * orbitSpeed;
    rig.moon.x = Math.cos(angle) * 66;
    rig.moon.y = Math.sin(angle) * 20 - 8;

    if (Math.sin(angle) < 0) {
      if (rig.moon.parent !== rig.backOrbitLayer) {
        rig.backOrbitLayer.addChild(rig.moon);
      }
      rig.moon.scale.set(0.82);
    } else {
      if (rig.moon.parent !== rig.frontOrbitLayer) {
        rig.frontOrbitLayer.addChild(rig.moon);
      }
      rig.moon.scale.set(1.05);
    }
  }

  rig.leftEye.y = eyeY;
  rig.rightEye.y = eyeY;
  const blinkCycle = time % 5;
  const isBlinking = blinkCycle > 4.82 && blinkCycle < 4.95;

  if (eyeExpr === 'happy') {
    rig.leftEyeOpen.visible = false;
    rig.rightEyeOpen.visible = false;
    rig.leftEyeHappy.visible = true;
    rig.rightEyeHappy.visible = true;
    rig.leftEye.scale.y = 1;
    rig.rightEye.scale.y = 1;
  } else if (eyeExpr === 'sleep' || isBlinking) {
    rig.leftEyeOpen.visible = true;
    rig.rightEyeOpen.visible = true;
    rig.leftEyeHappy.visible = false;
    rig.rightEyeHappy.visible = false;
    rig.leftEye.scale.y = 0.1;
    rig.rightEye.scale.y = 0.1;
  } else {
    rig.leftEyeOpen.visible = true;
    rig.rightEyeOpen.visible = true;
    rig.leftEyeHappy.visible = false;
    rig.rightEyeHappy.visible = false;
    rig.leftEye.scale.y = eyeScaleY;
    rig.rightEye.scale.y = eyeScaleY;
  }

  if (typeof lipSyncAmplitude === 'number' && lipSyncAmplitude > 0.01) {
    mouthExpr = 'talk';
  }
  const ampBucket =
    mouthExpr === 'talk'
      ? typeof lipSyncAmplitude === 'number'
        ? Math.round(lipSyncAmplitude * 20)
        : Math.floor(time * 24)
      : 0;
  const mouthKey = `${mouthExpr}:${ampBucket}`;
  if (rig.lastMouthKey !== mouthKey) {
    rig.lastMouthKey = mouthKey;
    drawMouthShape(rig.mouth, mouthExpr, time * 14, lipSyncAmplitude);
  }

  const sparkleOffsets = [
    { x: -56, y: -42 },
    { x: 58, y: -38 },
    { x: 48, y: 34 },
  ];
  rig.sparkles.forEach((star, idx) => {
    star.visible = showSparkles && !reducedMotion;
    if (star.visible) {
      const phase = time * 4 + idx * 2.1;
      star.x = sparkleOffsets[idx].x;
      star.y = sparkleOffsets[idx].y + Math.sin(phase) * 4;
      const pulse = 0.55 + Math.abs(Math.sin(phase)) * 0.65;
      star.scale.set(pulse);
      star.rotation = phase * 0.4;
    }
  });
}
