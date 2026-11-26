/**
 * Zack Pet — PixiJS Entry Point
 *
 * Renders the animated Zack companion on a transparent desktop overlay.
 * Supports smooth screen-coordinate dragging, all core CharacterStates,
 * speech bubbles, and reduced-motion accessibility.
 */

import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { CharacterState } from '../shared/types';

const EYE_BASE_Y = -10;
const MOUTH_BASE_Y = 12;

let currentState: CharacterState = 'idle';
let isDragging = false;
let dragStartWin = { x: 0, y: 0 };
let dragStartScreen = { x: 0, y: 0 };
let time = 0;
let moodTimeout: ReturnType<typeof setTimeout> | null = null;
let bubbleTimeout: ReturnType<typeof setTimeout> | null = null;

async function init(): Promise<void> {
  const app = new Application();

  await app.init({
    backgroundAlpha: 0,
    resizeTo: window,
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });

  const container = document.getElementById('pet-canvas');
  if (!container) return;
  container.appendChild(app.canvas);

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener('change', (e) => {
    prefersReducedMotion = e.matches;
  });

  const getBaseCenter = () => ({
    x: app.screen.width / 2,
    y: app.screen.height / 2 + 16,
  });

  // ── Character Container ──
  const character = new Container();
  const initialCenter = getBaseCenter();
  character.x = initialCenter.x;
  character.y = initialCenter.y;
  app.stage.addChild(character);

  // ── Planet Body ──
  const body = new Graphics();
  drawBody(body);
  character.addChild(body);

  // ── Ring ──
  const ring = new Graphics();
  drawRing(ring);
  ring.y = 5;
  character.addChild(ring);

  // ── Eyes ──
  const leftEye = new Graphics();
  const rightEye = new Graphics();
  drawEye(leftEye, -18, EYE_BASE_Y);
  drawEye(rightEye, 18, EYE_BASE_Y);
  character.addChild(leftEye);
  character.addChild(rightEye);

  // ── Cheeks ──
  const leftCheek = new Graphics();
  const rightCheek = new Graphics();
  drawCheek(leftCheek, -30, 5);
  drawCheek(rightCheek, 30, 5);
  character.addChild(leftCheek);
  character.addChild(rightCheek);

  // ── Mouth ──
  const mouth = new Graphics();
  drawMouth(mouth, 0, MOUTH_BASE_Y);
  character.addChild(mouth);

  // ── Orbiting Moon ──
  const moon = new Graphics();
  moon.circle(0, 0, 6).fill({ color: 0xfff8dc });
  character.addChild(moon);

  // ── Speech Bubble ──
  const bubbleContainer = new Container();
  bubbleContainer.visible = false;
  bubbleContainer.y = -72;
  character.addChild(bubbleContainer);

  const bubbleBg = new Graphics();
  bubbleContainer.addChild(bubbleBg);

  const bubbleText = new Text({
    text: '',
    style: new TextStyle({
      fontFamily: 'Cairo, Segoe UI, sans-serif',
      fontSize: 12,
      fill: 0xffffff,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 165,
    }),
  });
  bubbleText.anchor.set(0.5, 0.5);
  bubbleContainer.addChild(bubbleText);

  // ── Mouse Interaction & Smooth Screen-Coordinate Dragging ──
  character.eventMode = 'static';
  character.cursor = 'grab';
  character.hitArea = {
    contains: (x: number, y: number) => Math.sqrt(x * x + y * y) < 55,
  };

  character.on('pointerover', () => {
    window.petAPI?.setIgnoreMouseEvents(false);
  });

  character.on('pointerout', () => {
    if (!isDragging) {
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
    }
  });

  character.on('pointerdown', async (e) => {
    isDragging = true;
    currentState = 'dragging';
    character.cursor = 'grabbing';

    const nativeEvent = e.nativeEvent as PointerEvent | undefined;
    dragStartScreen = {
      x: nativeEvent?.screenX ?? e.screen.x,
      y: nativeEvent?.screenY ?? e.screen.y,
    };

    const pos = await window.petAPI?.getPosition();
    if (pos) {
      dragStartWin = { x: pos[0], y: pos[1] };
    }
  });

  window.addEventListener('pointermove', (e: PointerEvent) => {
    if (!isDragging) return;
    const dx = e.screenX - dragStartScreen.x;
    const dy = e.screenY - dragStartScreen.y;
    window.petAPI?.setPosition(dragStartWin.x + dx, dragStartWin.y + dy);
  });

  const endDrag = () => {
    if (!isDragging) return;
    isDragging = false;
    currentState = 'idle';
    character.cursor = 'grab';
    window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
  };

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // ── Listen for state/mood/bubble updates from chat ──
  const unsubState = window.petAPI?.onStateChanged((state: string) => {
    if (moodTimeout) {
      clearTimeout(moodTimeout);
      moodTimeout = null;
    }
    currentState = state as CharacterState;
  });

  const unsubMood = window.petAPI?.onMoodChanged((mood: string) => {
    currentState = mood as CharacterState;
    if (moodTimeout) clearTimeout(moodTimeout);
    moodTimeout = setTimeout(() => {
      if (currentState === mood) currentState = 'idle';
      moodTimeout = null;
    }, 3000);
  });

  const unsubBubble = window.petAPI?.onBubbleText((text: string) => {
    bubbleText.text = text;
    bubbleBg.clear();
    const paddingX = 12;
    const paddingY = 8;
    const w = Math.min(Math.max(bubbleText.width + paddingX * 2, 64), 210);
    const h = Math.min(bubbleText.height + paddingY * 2, 76);
    bubbleBg
      .roundRect(-w / 2, -h / 2, w, h, 10)
      .fill({ color: 0x1a1a3e, alpha: 0.92 })
      .stroke({ color: 0x4f8cff, width: 1.2, alpha: 0.6 });
    bubbleContainer.y = -Math.max(66, 48 + h / 2);
    bubbleContainer.visible = true;

    if (bubbleTimeout) clearTimeout(bubbleTimeout);
    bubbleTimeout = setTimeout(() => {
      bubbleContainer.visible = false;
      bubbleTimeout = null;
    }, 4000);
  });

  window.addEventListener('beforeunload', () => {
    unsubState?.();
    unsubMood?.();
    unsubBubble?.();
  });

  // ── Animation Loop ──
  app.ticker.add((ticker) => {
    const motionFactor = prefersReducedMotion ? 0.2 : 1;
    time += ticker.deltaTime * 0.02;

    const base = getBaseCenter();
    character.x = base.x;

    // Reset per-frame animated offsets cleanly
    let targetY = base.y;
    let targetRotation = 0;
    let targetScaleX = 1;
    let targetScaleY = 1;
    let eyeY = EYE_BASE_Y;
    let mouthScaleY = 1;
    let mouthScaleX = 1;

    switch (currentState) {
      case 'idle':
      case 'listening':
        targetY = base.y + Math.sin(time * 2) * 5 * motionFactor;
        break;

      case 'thinking':
        targetY = base.y + Math.sin(time * 4) * 3 * motionFactor;
        eyeY = EYE_BASE_Y - 4;
        break;

      case 'talking':
        targetY = base.y + Math.sin(time * 3) * 3 * motionFactor;
        mouthScaleY = 0.6 + Math.abs(Math.sin(time * 12)) * 1.4;
        mouthScaleX = 0.9 + Math.cos(time * 12) * 0.12;
        break;

      case 'happy':
      case 'excited':
        targetY = base.y + Math.abs(Math.sin(time * 6)) * -14 * motionFactor;
        targetScaleX = 1 + Math.sin(time * 8) * 0.05 * motionFactor;
        targetScaleY = 1 + Math.cos(time * 8) * 0.05 * motionFactor;
        break;

      case 'curious':
        targetY = base.y + Math.sin(time * 2.5) * 4 * motionFactor;
        targetRotation = 0.14 * motionFactor;
        eyeY = EYE_BASE_Y - 2;
        break;

      case 'sad':
        targetY = base.y + 8;
        targetRotation = Math.sin(time) * 0.02 * motionFactor;
        break;

      case 'sleeping':
        targetY = base.y + Math.sin(time * 1.2) * 2 * motionFactor;
        break;

      case 'dragging':
        targetScaleX = 1.08;
        targetScaleY = 0.92;
        break;
    }

    character.y = targetY;
    character.rotation = targetRotation;
    character.scale.set(targetScaleX, targetScaleY);
    leftEye.y = eyeY;
    rightEye.y = eyeY;
    mouth.scale.set(mouthScaleX, mouthScaleY);

    // Ring & moon orbit
    ring.rotation = prefersReducedMotion ? 0 : time * 0.5;
    const moonRadius = 60;
    const moonSpeed = currentState === 'excited' ? 3 : 1;
    moon.x = Math.cos(time * moonSpeed) * moonRadius;
    moon.y = Math.sin(time * moonSpeed) * (moonRadius * 0.3) - 10;

    // Blinking (every ~5s) or eyes closed while sleeping
    const blinkCycle = time % 5;
    if (currentState === 'sleeping' || (blinkCycle > 4.8 && blinkCycle < 4.95)) {
      leftEye.scale.y = 0.1;
      rightEye.scale.y = 0.1;
    } else if (currentState === 'curious') {
      leftEye.scale.y = 1.15;
      rightEye.scale.y = 1.15;
    } else {
      leftEye.scale.y = 1;
      rightEye.scale.y = 1;
    }
  });
}

function drawBody(g: Graphics): void {
  g.circle(0, 0, 45).fill({ color: 0x6bb5ff });
  g.circle(-5, -5, 40).fill({ color: 0x88ccff });
  g.circle(-10, -10, 25).fill({ color: 0xfff8dc, alpha: 0.15 });
}

function drawRing(g: Graphics): void {
  g.ellipse(0, 0, 65, 12).stroke({ color: 0xffd700, width: 4, alpha: 0.7 });
  g.ellipse(0, 0, 58, 10).stroke({ color: 0xffed88, width: 2, alpha: 0.4 });
}

function drawEye(g: Graphics, x: number, y: number): void {
  g.x = x;
  g.y = y;
  g.circle(0, 0, 8).fill({ color: 0xffffff });
  g.circle(0, 0, 5).fill({ color: 0x1a1a2e });
  g.circle(2, -2, 2).fill({ color: 0xffffff });
}

function drawCheek(g: Graphics, x: number, y: number): void {
  g.x = x;
  g.y = y;
  g.circle(0, 0, 8).fill({ color: 0xff9999, alpha: 0.4 });
}

function drawMouth(g: Graphics, x: number, y: number): void {
  g.x = x;
  g.y = y;
  g.arc(0, 0, 10, 0.1, Math.PI - 0.1).stroke({ color: 0x333355, width: 2 });
}

init().catch(console.error);
