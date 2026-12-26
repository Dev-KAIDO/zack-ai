/**
 * Zack AI Floating Desktop Companion — Lightweight 60fps 3-Style Canvas2D Runtime
 *
 * Uses the exact same `drawCompanion` renderer as the main Chat & Studio across
 * all 10 celestial bodies and all 3 visual styles (`voxel` | `glass` | `soft`),
 * with zero WebGL overhead, crisp DPI scaling, level symmetrical eyes, smooth
 * drag-to-move, smart frosted reply bubble ABOVE, and sleek floating glass
 * command input pill BELOW wired straight to Zack AI's existing chat pipeline.
 *
 * @module pet/main
 */

import {
  computeSmartBubbleLayout,
  DEFAULT_BUBBLE_DELAY_MS,
  DEFAULT_BUBBLE_DURATION_MS,
  mapCharacterStateToEmotion,
  resolveBubbleSchedule,
  resolvePetWindowMetrics,
} from '../shared/celestial';
import { normalizeCharacterId } from '../shared/characters/catalog';
import {
  createCompanionMotionState,
  drawCompanion,
  stepCompanionMotion,
} from '../shared/companion-renderer';
import type { CompanionEmotion, CompanionStyle, PetSettings } from '../shared/types';

const DRAG_THRESHOLD_PX = 5;
const DUPLICATE_BUBBLE_COOLDOWN_MS = 1200;

let currentEmotion: CompanionEmotion = 'idle';
let petSettings: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
  activeCharacterId: 'earth',
  visualStyle: 'glass',
  qualityTier: 'auto',
  petSize: 'medium',
  autonomousMovement: true,
  bubbleDelayMs: DEFAULT_BUBBLE_DELAY_MS,
  bubbleDurationMs: DEFAULT_BUBBLE_DURATION_MS,
};

let isPointerDown = false;
let isDragging = false;
let isInsideHitArea = false;
let isHoveringCompanion = false;
let hudOpen = false;
let dragStartWin = { x: 0, y: 0 };
let dragStartScreen = { x: 0, y: 0 };
const gazeTarget = { x: 0, y: 0 };
const gazeCurrent = { x: 0, y: 0 };
let audioAmplitude = 0;

let moodTimeout: ReturnType<typeof setTimeout> | null = null;
let bubbleDelayTimeout: ReturnType<typeof setTimeout> | null = null;
let bubbleHideTimeout: ReturnType<typeof setTimeout> | null = null;
let lipSyncTimeout: ReturnType<typeof setTimeout> | null = null;
let lastBubbleText = '';
let lastBubbleAtMs = 0;
let lastManualNotifyMs = 0;
let lastActivityAtMs = Date.now();
const AUTO_SLEEPY_AFTER_MS = 45_000;

function getEffectiveOrbCenterY(height: number): number {
  return hudOpen ? height * 0.46 : height * 0.5;
}

function getEffectiveOrbRadiusPx(width: number, height: number): number {
  const ratio = hudOpen ? 0.36 : 0.42;
  return Math.max(30, (Math.min(width, height) / 2) * ratio * 1.15);
}

function isPointInsideRect(el: HTMLElement | null, clientX: number, clientY: number): boolean {
  if (!el || !el.classList.contains('visible')) return false;
  const rect = el.getBoundingClientRect();
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

function isPointInteractive(
  clientX: number,
  clientY: number,
  bubbleEl: HTMLElement | null,
  hudEl: HTMLElement | null,
  sideTriggerEl: HTMLElement | null
): boolean {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const cx = w / 2;
  const cy = getEffectiveOrbCenterY(h);
  // Generous horizontal envelope catches clicks cleanly on both floating hands too!
  const hitR = getEffectiveOrbRadiusPx(w, h) * 1.3;
  if (Math.hypot((clientX - cx) * 0.82, clientY - cy) <= hitR) return true;
  if (isPointInsideRect(bubbleEl, clientX, clientY)) return true;
  if (isPointInsideRect(hudEl, clientX, clientY)) return true;
  if (isPointInsideRect(sideTriggerEl, clientX, clientY)) return true;
  return false;
}

async function init(): Promise<void> {
  const canvas = document.getElementById('pet-canvas') as HTMLCanvasElement | null;
  const bubbleEl = document.getElementById('pet-bubble');
  const bubbleTextEl = document.getElementById('pet-bubble-text');
  const hudForm = document.getElementById('pet-hud-bar') as HTMLFormElement | null;
  const hudInput = document.getElementById('pet-hud-input') as HTMLInputElement | null;
  const hudOpenChatBtn = document.getElementById('pet-hud-open');
  const sideTriggerBtn = document.getElementById('pet-side-trigger');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  try {
    const initial = await window.petAPI?.getSettings();
    if (initial) petSettings = initial;
  } catch {
    // Keep defaults
  }

  let activeMetrics = resolvePetWindowMetrics(petSettings.petSize);
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let osReducedMotion = reducedMotionQuery.matches;

  let canvasW = 0;
  let canvasH = 0;
  let rafId = 0;
  const startMs = performance.now();
  let prevMs = startMs;
  const motionState = createCompanionMotionState();

  const syncCanvasSize = () => {
    const w = Math.max(120, Math.round(window.innerWidth || activeMetrics.windowWidth));
    const h = Math.max(120, Math.round(window.innerHeight || activeMetrics.windowHeight));
    const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
    if (w === canvasW && h === canvasH && canvas.width === Math.round(w * dpr)) return;
    canvasW = w;
    canvasH = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const getEffectiveEmotion = (): CompanionEmotion => {
    if (isDragging) return 'happy';
    if (currentEmotion !== 'idle') return currentEmotion;
    if (petSettings.mode === 'quiet') return 'sleepy';
    if (petSettings.mode === 'focus') return 'focused';
    if (!isHoveringCompanion && !hudOpen && Date.now() - lastActivityAtMs > AUTO_SLEEPY_AFTER_MS) {
      return 'sleepy';
    }
    return 'idle';
  };

  const syncControlsPlacement = () => {
    const w = window.innerWidth || activeMetrics.windowWidth;
    const h = window.innerHeight || activeMetrics.windowHeight;
    const orbCy = getEffectiveOrbCenterY(h);
    const visualR = (Math.min(w, h) / 2) * (hudOpen ? 0.36 : 0.4);
    if (hudForm) {
      // Snug balanced gap directly beneath the planet (~14px), clamped cleanly even for 'xs' (224px)
      const topPx = Math.min(h - 46, Math.round(orbCy + visualR + 14));
      hudForm.style.top = `${topPx}px`;
    }
    if (sideTriggerBtn) {
      // Clear breathing room above the raised right hand & planet crown!
      const triggerLeftPx = Math.min(w - 16, Math.round(w / 2 + visualR + 30));
      const triggerTopPx = Math.max(18, Math.round(orbCy - visualR * 0.88));
      sideTriggerBtn.style.left = `${triggerLeftPx}px`;
      sideTriggerBtn.style.top = `${triggerTopPx}px`;
    }
    if (bubbleEl && !bubbleEl.style.top) {
      const maxBottom = Math.max(8, h - 56);
      const desiredBottom = Math.round(h - (orbCy - visualR * 0.92) + 6);
      bubbleEl.style.bottom = `${Math.min(maxBottom, Math.max(52, desiredBottom))}px`;
    }
  };

  const syncSideTrigger = () => {
    sideTriggerBtn?.classList.toggle('visible', !hudOpen && isHoveringCompanion);
  };

  const setHudOpen = (open: boolean) => {
    hudOpen = open;
    hudForm?.classList.toggle('visible', open);
    syncControlsPlacement();
    syncSideTrigger();
    window.petAPI?.setFocusable?.(open);
    if (open) {
      window.petAPI?.notifyManualInteraction?.();
      window.petAPI?.setIgnoreMouseEvents(false);
      isInsideHitArea = true;
      window.setTimeout(() => hudInput?.focus(), 40);
    } else {
      hudInput?.blur();
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
      isInsideHitArea = false;
    }
    if (bubbleEl?.classList.contains('visible')) {
      void positionBubbleSmartly();
    }
  };

  const clearBubbleTimers = () => {
    if (bubbleDelayTimeout) {
      clearTimeout(bubbleDelayTimeout);
      bubbleDelayTimeout = null;
    }
    if (bubbleHideTimeout) {
      clearTimeout(bubbleHideTimeout);
      bubbleHideTimeout = null;
    }
  };

  const hideBubble = () => {
    clearBubbleTimers();
    if (bubbleEl) {
      bubbleEl.classList.remove('visible');
      bubbleEl.classList.remove('active-wave');
    }
  };

  const positionBubbleSmartly = async () => {
    if (!bubbleEl) return;
    let ctxInfo: {
      bounds: { x: number; y: number; width: number; height: number };
      workArea: { x: number; y: number; width: number; height: number };
    } | null = null;
    try {
      ctxInfo = (await window.petAPI?.getOverlayContext?.()) ?? null;
    } catch {
      ctxInfo = null;
    }

    const bounds = ctxInfo?.bounds ?? {
      x: 100,
      y: 100,
      width: window.innerWidth || activeMetrics.windowWidth,
      height: window.innerHeight || activeMetrics.windowHeight,
    };
    const workArea = ctxInfo?.workArea ?? {
      x: 0,
      y: 0,
      width: window.screen?.availWidth || 1920,
      height: window.screen?.availHeight || 1040,
    };

    const layout = computeSmartBubbleLayout({
      bounds,
      workArea,
      orbHitRadiusPx: Math.round(activeMetrics.orbHitRadiusPx * 0.78),
    });

    bubbleEl.dataset.align = layout.horizontalAlign;
    bubbleEl.style.maxWidth = `${Math.min(264, layout.maxWidthPx)}px`;

    // Prefer keeping bubble ABOVE the companion whenever glass input pill is open below
    const placeTop = hudOpen || layout.placement === 'top';
    const orbCy = getEffectiveOrbCenterY(bounds.height);
    const orbR = Math.round(Math.min(bounds.width, bounds.height) * 0.225);

    if (placeTop) {
      const bottomOffset = Math.max(8, Math.round(bounds.height - (orbCy - orbR) + 12));
      bubbleEl.style.top = '';
      bubbleEl.style.bottom = `${bottomOffset}px`;
    } else {
      const topOffset = Math.max(8, Math.round(orbCy + orbR + 12));
      bubbleEl.style.bottom = '';
      bubbleEl.style.top = `${topOffset}px`;
    }
  };

  const showBubbleMessage = (rawText: string) => {
    if (!bubbleEl || !bubbleTextEl || !petSettings.visible || petSettings.muted || petSettings.mode === 'hidden') {
      return;
    }
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const nowMs = Date.now();
    if (trimmed === lastBubbleText && nowMs - lastBubbleAtMs < DUPLICATE_BUBBLE_COOLDOWN_MS) {
      return;
    }
    lastBubbleText = trimmed;
    lastBubbleAtMs = nowMs;

    clearBubbleTimers();
    const { delayMs, durationMs } = resolveBubbleSchedule({
      text: trimmed,
      delayMs: petSettings.bubbleDelayMs,
      durationMs: petSettings.bubbleDurationMs,
    });

    bubbleDelayTimeout = setTimeout(() => {
      bubbleDelayTimeout = null;
      bubbleTextEl.textContent = trimmed;
      const eff = getEffectiveEmotion();
      bubbleEl.classList.toggle('active-wave', eff === 'thinking' || eff === 'speaking' || eff === 'listening');
      void positionBubbleSmartly();
      bubbleEl.classList.add('visible');

      const keepLonger = hudOpen && trimmed.length > 40 ? Math.max(durationMs, 8000) : durationMs;
      bubbleHideTimeout = setTimeout(() => {
        bubbleHideTimeout = null;
        bubbleEl.classList.remove('visible');
        bubbleEl.classList.remove('active-wave');
      }, keepLonger);
    }, delayMs);
  };

  const renderFrame = (nowMs: number) => {
    const hidden = !petSettings.visible || petSettings.mode === 'hidden' || document.hidden;
    if (hidden) {
      rafId = 0;
      return;
    }

    syncCanvasSize();
    const dtSec = Math.max(0, Math.min(0.05, (nowMs - prevMs) / 1000));
    prevMs = nowMs;
    const gazeK = 1 - Math.exp(-dtSec * 11);
    gazeCurrent.x += (gazeTarget.x - gazeCurrent.x) * gazeK;
    gazeCurrent.y += (gazeTarget.y - gazeCurrent.y) * gazeK;

    const charId = normalizeCharacterId(petSettings.activeCharacterId);
    const style: CompanionStyle = petSettings.visualStyle ?? 'glass';
    const effEmotion = getEffectiveEmotion();
    const reduced = osReducedMotion || petSettings.reducedMotion;
    const timeSec = reduced ? 0 : (nowMs - startMs) / 1000;

    stepCompanionMotion(motionState, dtSec, effEmotion, isHoveringCompanion || hudOpen, reduced);

    // Slight vertical shift keeps crisp space for the glass input pill below when HUD is open
    const cyShift = hudOpen ? -Math.round(canvasH * 0.04) : 0;
    ctx.save();
    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.translate(0, cyShift);
    drawCompanion({
      ctx,
      characterId: charId,
      style,
      emotion: effEmotion,
      width: canvasW,
      height: canvasH,
      timeSec,
      gazeX: gazeCurrent.x,
      gazeY: gazeCurrent.y,
      audioAmplitude,
      reducedMotion: reduced,
      radiusRatio: hudOpen ? 0.35 : 0.39,
      showHands: true,
      handsActive: isHoveringCompanion || hudOpen,
      handPhase: motionState.handPhase,
      bobPhase: motionState.bobPhase,
      tiltRad: motionState.tiltRad,
      activeMix: motionState.activeMix,
      handPose: {
        leftX: motionState.leftX,
        leftY: motionState.leftY,
        rightX: motionState.rightX,
        rightY: motionState.rightY,
        leftRot: motionState.leftRot,
        rightRot: motionState.rightRot,
      },
    });
    ctx.restore();

    rafId = window.requestAnimationFrame(renderFrame);
  };

  const ensureLoop = () => {
    const hidden = !petSettings.visible || petSettings.mode === 'hidden' || document.hidden;
    if (hidden) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      hideBubble();
      if (hudOpen) setHudOpen(false);
      return;
    }
    if (!rafId) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  };

  ensureLoop();
  syncControlsPlacement();

  reducedMotionQuery.addEventListener('change', (e) => {
    osReducedMotion = e.matches;
    ensureLoop();
    syncControlsPlacement();
  });

  document.addEventListener('visibilitychange', () => ensureLoop());
  window.addEventListener('resize', () => {
    syncCanvasSize();
    syncControlsPlacement();
    if (bubbleEl?.classList.contains('visible')) {
      void positionBubbleSmartly();
    }
  });

  // Pointer hover gaze + airtight click-through hit testing (zero async / zero layout thrash!)
  document.addEventListener('mousemove', (e) => {
    const w = window.innerWidth || activeMetrics.windowWidth;
    const h = window.innerHeight || activeMetrics.windowHeight;
    gazeTarget.x = Math.max(-1, Math.min(1, (e.clientX / w) * 2 - 1));
    gazeTarget.y = Math.max(-1, Math.min(1, (e.clientY / h) * 2 - 1));

    const hitNow = isPointInteractive(e.clientX, e.clientY, bubbleEl, hudForm, sideTriggerBtn);
    if (hitNow !== isHoveringCompanion) {
      isHoveringCompanion = hitNow;
      syncSideTrigger();
    }
    if (!isPointerDown && hitNow !== isInsideHitArea) {
      isInsideHitArea = hitNow;
      document.body.style.cursor = hitNow ? 'pointer' : 'default';
      window.petAPI?.setIgnoreMouseEvents(!hitNow, { forward: true });
    }

    if (hitNow && Date.now() - lastManualNotifyMs > 800) {
      lastManualNotifyMs = Date.now();
      window.petAPI?.notifyManualInteraction?.();
    }

    if (isPointerDown) {
      const dx = e.screenX - dragStartScreen.x;
      const dy = e.screenY - dragStartScreen.y;
      if (Math.abs(dx) > DRAG_THRESHOLD_PX || Math.abs(dy) > DRAG_THRESHOLD_PX) {
        isDragging = true;
        document.body.style.cursor = 'grabbing';
      }
      if (isDragging) {
        lastActivityAtMs = Date.now();
        window.petAPI?.setPosition(dragStartWin.x + dx, dragStartWin.y + dy);
      }
    }
  });

  document.addEventListener('mouseleave', () => {
    gazeTarget.x = 0;
    gazeTarget.y = 0;
    isHoveringCompanion = false;
    syncSideTrigger();
    if (!isPointerDown && !hudOpen && isInsideHitArea) {
      isInsideHitArea = false;
      document.body.style.cursor = 'default';
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
    }
  });

  document.addEventListener('mousedown', async (e) => {
    if (e.button !== 0) return;
    const hitBubble = isPointInsideRect(bubbleEl, e.clientX, e.clientY);
    const hitHud = isPointInsideRect(hudForm, e.clientX, e.clientY);
    const hitSide = isPointInsideRect(sideTriggerBtn, e.clientX, e.clientY);
    if (hitBubble) {
      window.petAPI?.focusMainWindow();
      return;
    }
    if (hitHud || hitSide) {
      return; // Let form/input/side trigger handle clicks natively!
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = getEffectiveOrbCenterY(h);
    const orbR = getEffectiveOrbRadiusPx(w, h);
    if (Math.hypot((e.clientX - cx) * 0.82, e.clientY - cy) > orbR * 1.3) return;

    // Clicking the LEFT floating hand opens the full main Chat window; clicking planet or RIGHT hand toggles glass input pill!
    const clickedLeftHand = e.clientX < cx - orbR * 0.92;
    if (clickedLeftHand) {
      window.petAPI?.focusMainWindow();
      return;
    }

    window.petAPI?.notifyManualInteraction?.();
    lastActivityAtMs = Date.now();
    isPointerDown = true;
    isDragging = false;
    dragStartScreen = { x: e.screenX, y: e.screenY };
    const pos = await window.petAPI?.getPosition();
    if (pos) dragStartWin = { x: pos[0], y: pos[1] };
  });

  document.addEventListener('mouseup', () => {
    if (!isPointerDown) return;
    const wasDragging = isDragging;
    isPointerDown = false;
    isDragging = false;
    document.body.style.cursor = isInsideHitArea ? 'pointer' : 'default';

    if (wasDragging) {
      if (bubbleEl?.classList.contains('visible')) {
        void positionBubbleSmartly();
      }
    } else {
      // Single nimble click toggles the sleek glass command input pill below!
      setHudOpen(!hudOpen);
    }
  });

  // Glass Command Input Pill handlers
  hudForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = hudInput?.value.trim() ?? '';
    if (!text) return;
    lastActivityAtMs = Date.now();
    window.petAPI?.sendQuickPrompt?.(text);
    if (hudInput) hudInput.value = '';
    currentEmotion = 'thinking';
    showBubbleMessage('يفكّر في سؤالك...');
  });

  hudOpenChatBtn?.addEventListener('click', () => {
    setHudOpen(false);
    window.petAPI?.focusMainWindow();
  });

  sideTriggerBtn?.addEventListener('click', () => {
    setHudOpen(true);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && hudOpen) {
      e.preventDefault();
      setHudOpen(false);
    }
  });

  // Live IPC event bindings
  window.petAPI?.onSettingsChanged((nextSettings) => {
    petSettings = nextSettings;
    activeMetrics = resolvePetWindowMetrics(nextSettings.petSize);
    ensureLoop();
    syncControlsPlacement();
  });

  window.petAPI?.onMoodChanged((mood) => {
    currentEmotion = mapCharacterStateToEmotion(mood);
    if (moodTimeout) clearTimeout(moodTimeout);
    moodTimeout = setTimeout(() => {
      currentEmotion = 'idle';
    }, 3200);
  });

  window.petAPI?.onStateChanged((state) => {
    currentEmotion = mapCharacterStateToEmotion(state);
    if (bubbleEl) {
      const activeWave =
        currentEmotion === 'thinking' || currentEmotion === 'speaking' || currentEmotion === 'listening';
      bubbleEl.classList.toggle('active-wave', activeWave);
    }
  });

  window.petAPI?.onBubbleText((text) => {
    showBubbleMessage(text);
  });

  window.petAPI?.onLipSync((amp) => {
    audioAmplitude = Math.max(0, Math.min(1, amp));
    if (lipSyncTimeout) clearTimeout(lipSyncTimeout);
    if (amp > 0.02) {
      lipSyncTimeout = setTimeout(() => {
        audioAmplitude = 0;
      }, 280);
    }
  });
}

void init();
