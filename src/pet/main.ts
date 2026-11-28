/**
 * Zack Pet — PixiJS Runtime Entry Point
 *
 * Drives the layered 2.5D Zack character rig on a transparent overlay window,
 * handling click-vs-drag interaction, companion settings, reduced-motion,
 * and ticker pausing when hidden for zero idle overhead.
 */

import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { CharacterState, PetSettings } from '../shared/types';
import { createZackRig, updateZackRig } from './characters/zack-rig';

const DRAG_THRESHOLD_PX = 5;

let currentState: CharacterState = 'idle';
let petSettings: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
};

let isPointerDown = false;
let isDragging = false;
let dragStartWin = { x: 0, y: 0 };
let dragStartScreen = { x: 0, y: 0 };
let time = 0;
let lipSyncAmplitude: number | undefined;
let lipSyncTimeout: ReturnType<typeof setTimeout> | null = null;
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
  let osReducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener('change', (e) => {
    osReducedMotion = e.matches;
  });

  const rig = createZackRig();
  app.stage.addChild(rig.root);

  const getBaseCenter = () => ({
    x: app.screen.width / 2,
    y: app.screen.height / 2 + 18,
  });

  // ── Speech Bubble ──
  const bubbleContainer = new Container();
  bubbleContainer.visible = false;
  bubbleContainer.y = -70;
  rig.root.addChild(bubbleContainer);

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

  const syncTickerState = () => {
    const shouldRun = petSettings.visible && petSettings.mode !== 'hidden';
    if (shouldRun) {
      if (!app.ticker.started) app.ticker.start();
    } else {
      if (app.ticker.started) app.ticker.stop();
      bubbleContainer.visible = false;
    }
  };

  // Load initial companion settings
  try {
    const initial = await window.petAPI?.getSettings();
    if (initial) {
      petSettings = initial;
      syncTickerState();
    }
  } catch {
    // Keep defaults if settings fetch fails
  }

  // ── Mouse Interaction (Click to focus chat, Drag >= 5px to reposition) ──
  rig.root.eventMode = 'static';
  rig.root.cursor = 'grab';
  rig.root.hitArea = {
    contains: (x: number, y: number) => Math.sqrt(x * x + y * y) < 58,
  };

  rig.root.on('pointerover', () => {
    window.petAPI?.setIgnoreMouseEvents(false);
  });

  rig.root.on('pointerout', () => {
    if (!isPointerDown) {
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
    }
  });

  rig.root.on('pointerdown', async (e) => {
    isPointerDown = true;
    isDragging = false;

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
    if (!isPointerDown) return;
    const dx = e.screenX - dragStartScreen.x;
    const dy = e.screenY - dragStartScreen.y;

    if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      isDragging = true;
      currentState = 'dragging';
      rig.root.cursor = 'grabbing';
    }

    if (isDragging) {
      window.petAPI?.setPosition(dragStartWin.x + dx, dragStartWin.y + dy);
    }
  });

  const endPointer = () => {
    if (!isPointerDown) return;
    const wasClick = !isDragging;
    isPointerDown = false;
    isDragging = false;
    rig.root.cursor = 'grab';
    if (currentState === 'dragging') {
      currentState = 'idle';
    }
    window.petAPI?.setIgnoreMouseEvents(true, { forward: true });

    if (wasClick) {
      window.petAPI?.focusMainWindow();
    }
  };

  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  // ── IPC Listeners ──
  const unsubSettings = window.petAPI?.onSettingsChanged((next) => {
    petSettings = next;
    syncTickerState();
  });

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
    if (petSettings.muted || petSettings.mode === 'quiet' || petSettings.mode === 'focus') {
      return;
    }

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

  const unsubLipSync = window.petAPI?.onLipSync?.((amplitude: number) => {
    if (lipSyncTimeout) clearTimeout(lipSyncTimeout);
    if (amplitude <= 0.01) {
      lipSyncAmplitude = undefined;
      return;
    }
    lipSyncAmplitude = amplitude;
    lipSyncTimeout = setTimeout(() => {
      lipSyncAmplitude = undefined;
      lipSyncTimeout = null;
    }, 250);
  });

  window.addEventListener('beforeunload', () => {
    unsubSettings?.();
    unsubState?.();
    unsubMood?.();
    unsubBubble?.();
    unsubLipSync?.();
  });

  // ── Animation Ticker ──
  app.ticker.add((ticker) => {
    time += ticker.deltaTime * 0.02;
    const base = getBaseCenter();
    const effectiveState: CharacterState =
      petSettings.mode === 'quiet' && currentState === 'idle' ? 'sleeping' : currentState;

    updateZackRig(rig, {
      baseX: base.x,
      baseY: base.y,
      state: effectiveState,
      mode: petSettings.mode,
      time,
      reducedMotion: osReducedMotion || petSettings.reducedMotion,
      lipSyncAmplitude,
    });
  });
}

init().catch(console.error);
