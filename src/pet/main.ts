/**
 * Zack AI Desktop Companion Overlay — Unified Three.js Runtime
 *
 * Shares the exact same `CelestialSceneEngine` kernel used in `mainWindow`,
 * rendering transparent-background 3D celestial bodies with pre-multiplied
 * safe coronal glow, user-scalable framing, manual-priority drag bounds,
 * smart screen-aware bubbles, reduced motion, and 2D spherical fallback.
 *
 * @module pet/main
 */

import {
  getCelestialPreviewImageUrl,
  resolveCelestialTextures,
} from '../renderer/celestial/texture-manifest';
import {
  CelestialSceneEngine,
  computeSmartBubbleLayout,
  DEFAULT_BUBBLE_DELAY_MS,
  DEFAULT_BUBBLE_DURATION_MS,
  mapCharacterStateToEmotion,
  resolveBubbleSchedule,
  resolvePetWindowMetrics,
} from '../shared/celestial';
import {
  getCharacterProfile,
  normalizeCharacterId,
} from '../shared/characters/catalog';
import type { CompanionEmotion, PetSettings } from '../shared/types';

const DRAG_THRESHOLD_PX = 5;
const DUPLICATE_BUBBLE_COOLDOWN_MS = 1500;

let currentEmotion: CompanionEmotion = 'idle';
let petSettings: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
  activeCharacterId: 'earth',
  qualityTier: 'auto',
  petSize: 'medium',
  autonomousMovement: true,
  bubbleDelayMs: DEFAULT_BUBBLE_DELAY_MS,
  bubbleDurationMs: DEFAULT_BUBBLE_DURATION_MS,
};

let isPointerDown = false;
let isDragging = false;
let isInsideHitArea = false;
let dragStartWin = { x: 0, y: 0 };
let dragStartScreen = { x: 0, y: 0 };
let moodTimeout: ReturnType<typeof setTimeout> | null = null;
let bubbleDelayTimeout: ReturnType<typeof setTimeout> | null = null;
let bubbleHideTimeout: ReturnType<typeof setTimeout> | null = null;
let lipSyncTimeout: ReturnType<typeof setTimeout> | null = null;
let lastBubbleText = '';
let lastBubbleAtMs = 0;
let lastBubbleHoverNotifyMs = 0;

function isPointInsideSphere(clientX: number, clientY: number, hitRadiusPx: number): boolean {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  return Math.hypot(clientX - cx, clientY - cy) <= hitRadiusPx;
}

function isPointInsideVisibleBubble(
  bubbleEl: HTMLElement | null,
  clientX: number,
  clientY: number
): boolean {
  if (!bubbleEl || !bubbleEl.classList.contains('visible')) return false;
  const rect = bubbleEl.getBoundingClientRect();
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

async function init(): Promise<void> {
  const canvasHost = document.getElementById('pet-canvas');
  const bubbleEl = document.getElementById('pet-bubble');
  const fallbackEl = document.getElementById('pet-fallback');
  const fallbackImg = document.getElementById('pet-fallback-img') as HTMLImageElement | null;
  if (!canvasHost) return;

  try {
    const initial = await window.petAPI?.getSettings();
    if (initial) {
      petSettings = initial;
    }
  } catch {
    // Keep defaults
  }

  let activeMetrics = resolvePetWindowMetrics(petSettings.petSize);
  document.documentElement.style.setProperty(
    '--fallback-orb-size',
    `${activeMetrics.fallbackOrbPx}px`
  );

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let osReducedMotion = reducedMotionQuery.matches;

  const updateFallbackImage = () => {
    const profile = getCharacterProfile(petSettings.activeCharacterId);
    const url = getCelestialPreviewImageUrl(profile.visual.textureSet);
    if (fallbackImg && url) {
      fallbackImg.src = url;
      fallbackImg.alt = profile.localizedName.en;
    }
  };

  const applyEffectiveEmotion = () => {
    const effective: CompanionEmotion =
      petSettings.mode === 'quiet' && currentEmotion === 'idle'
        ? 'sleepy'
        : petSettings.mode === 'focus' && currentEmotion === 'idle'
          ? 'focused'
          : currentEmotion;
    engine.setEmotion(effective);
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
    }
  };

  const positionBubbleSmartly = async () => {
    if (!bubbleEl) return;
    let ctx: {
      bounds: { x: number; y: number; width: number; height: number };
      workArea: { x: number; y: number; width: number; height: number };
    } | null = null;
    try {
      ctx = (await window.petAPI?.getOverlayContext?.()) ?? null;
    } catch {
      ctx = null;
    }

    const bounds = ctx?.bounds ?? {
      x: 100,
      y: 100,
      width: window.innerWidth || activeMetrics.windowWidth,
      height: window.innerHeight || activeMetrics.windowHeight,
    };
    const workArea = ctx?.workArea ?? {
      x: 0,
      y: 0,
      width: window.screen?.availWidth || 1920,
      height: window.screen?.availHeight || 1040,
    };

    const layout = computeSmartBubbleLayout({
      bounds,
      workArea,
      orbHitRadiusPx: activeMetrics.orbHitRadiusPx,
    });

    bubbleEl.dataset.align = layout.horizontalAlign;
    bubbleEl.style.maxWidth = `${layout.maxWidthPx}px`;
    if (layout.placement === 'top') {
      const safeClearancePx = Math.round(activeMetrics.orbHitRadiusPx * 1.18);
      const bottomOffset = Math.max(8, Math.round(bounds.height - (bounds.height / 2 - safeClearancePx)));
      bubbleEl.style.top = '';
      bubbleEl.style.bottom = `${bottomOffset}px`;
    } else {
      const safeClearancePx = Math.round(activeMetrics.orbHitRadiusPx * 1.18);
      const topOffset = Math.max(8, Math.round(bounds.height / 2 + safeClearancePx));
      bubbleEl.style.bottom = '';
      bubbleEl.style.top = `${topOffset}px`;
    }
  };

  const syncEngineLifecycle = () => {
    const hidden = !petSettings.visible || petSettings.mode === 'hidden' || document.hidden;
    engine.setPaused(hidden);
    if (hidden) {
      hideBubble();
    }
  };

  const engine = new CelestialSceneEngine({
    characterId: normalizeCharacterId(petSettings.activeCharacterId),
    emotion: currentEmotion,
    qualityTier: petSettings.qualityTier ?? 'auto',
    reducedMotion: osReducedMotion || petSettings.reducedMotion,
    compact: true,
    transparentBackground: true,
    cameraDistanceFactor: activeMetrics.cameraDistanceFactor,
    resolveTextures: resolveCelestialTextures,
    onStatusChange: (status) => {
      const showFallback = status === 'fallback-2d' || status === 'context-lost';
      if (fallbackEl) {
        fallbackEl.classList.toggle('visible', showFallback);
      }
      if (showFallback) updateFallbackImage();
    },
  });

  if (!engine.mount(canvasHost)) {
    updateFallbackImage();
    fallbackEl?.classList.add('visible');
  }

  applyEffectiveEmotion();
  syncEngineLifecycle();

  const onReducedChange = (e: MediaQueryListEvent) => {
    osReducedMotion = e.matches;
    engine.setQuality(
      petSettings.qualityTier ?? 'auto',
      osReducedMotion || petSettings.reducedMotion
    );
  };
  reducedMotionQuery.addEventListener('change', onReducedChange);

  const onVisChange = () => syncEngineLifecycle();
  document.addEventListener('visibilitychange', onVisChange);

  const onResize = () => {
    engine.resize(window.innerWidth, window.innerHeight);
    if (bubbleEl?.classList.contains('visible')) {
      void positionBubbleSmartly();
    }
  };
  window.addEventListener('resize', onResize);

  const onPointerLeave = () => {
    engine.setPointerNormalized(0, 0);
    if (!isPointerDown && isInsideHitArea) {
      isInsideHitArea = false;
      document.body.style.cursor = 'default';
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
    }
  };
  window.addEventListener('pointerleave', onPointerLeave);

  // Pointer hit-testing + click-through transparency + smooth desktop drag with manual priority
  window.addEventListener('pointermove', (e: PointerEvent) => {
    if (window.innerWidth > 0 && window.innerHeight > 0) {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      engine.setPointerNormalized(nx, ny);
    }

    if (isPointerDown) {
      const dx = e.screenX - dragStartScreen.x;
      const dy = e.screenY - dragStartScreen.y;

      if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        isDragging = true;
        engine.setEmotion('focused');
        document.body.style.cursor = 'grabbing';
        window.petAPI?.notifyManualInteraction?.();
      }

      if (isDragging) {
        window.petAPI?.setPosition(dragStartWin.x + dx, dragStartWin.y + dy);
      }
      return;
    }

    const overSphere = isPointInsideSphere(e.clientX, e.clientY, activeMetrics.orbHitRadiusPx);
    const overBubble = isPointInsideVisibleBubble(bubbleEl, e.clientX, e.clientY);
    const inside = overSphere || overBubble;

    if (overBubble) {
      const now = Date.now();
      if (now - lastBubbleHoverNotifyMs > 3000) {
        lastBubbleHoverNotifyMs = now;
        window.petAPI?.notifyManualInteraction?.();
      }
    }

    if (inside !== isInsideHitArea) {
      isInsideHitArea = inside;
      if (inside) {
        window.petAPI?.setIgnoreMouseEvents(false);
        document.body.style.cursor = overBubble ? 'pointer' : 'grab';
      } else {
        window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
        document.body.style.cursor = 'default';
      }
    } else if (inside) {
      document.body.style.cursor = overBubble ? 'pointer' : 'grab';
    }
  });

  window.addEventListener('pointerdown', async (e: PointerEvent) => {
    if (isPointInsideVisibleBubble(bubbleEl, e.clientX, e.clientY)) {
      hideBubble();
      window.petAPI?.notifyManualInteraction?.();
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
      isInsideHitArea = false;
      document.body.style.cursor = 'default';
      return;
    }

    if (!isPointInsideSphere(e.clientX, e.clientY, activeMetrics.orbHitRadiusPx)) return;
    isPointerDown = true;
    isDragging = false;
    dragStartScreen = { x: e.screenX, y: e.screenY };
    window.petAPI?.notifyManualInteraction?.();

    const pos = await window.petAPI?.getPosition();
    if (pos) {
      dragStartWin = { x: pos[0], y: pos[1] };
    }
  });

  const endPointer = () => {
    if (!isPointerDown) return;
    const wasClick = !isDragging;
    isPointerDown = false;
    isDragging = false;
    document.body.style.cursor = isInsideHitArea ? 'grab' : 'default';
    applyEffectiveEmotion();

    if (!isInsideHitArea) {
      window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
    }
    if (wasClick) {
      window.petAPI?.focusMainWindow();
    } else if (bubbleEl?.classList.contains('visible')) {
      void positionBubbleSmartly();
    }
  };

  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  const unsubSettings = window.petAPI?.onSettingsChanged((next) => {
    const prevChar = petSettings.activeCharacterId;
    const prevSize = petSettings.petSize;
    petSettings = next;

    activeMetrics = resolvePetWindowMetrics(next.petSize);
    document.documentElement.style.setProperty(
      '--fallback-orb-size',
      `${activeMetrics.fallbackOrbPx}px`
    );

    if (next.activeCharacterId && next.activeCharacterId !== prevChar) {
      engine.setCharacter(normalizeCharacterId(next.activeCharacterId));
      updateFallbackImage();
    }
    if (next.petSize !== prevSize) {
      engine.setCameraDistanceFactor(activeMetrics.cameraDistanceFactor);
      engine.resize(window.innerWidth, window.innerHeight);
      if (bubbleEl?.classList.contains('visible')) {
        void positionBubbleSmartly();
      }
    }

    engine.setQuality(
      next.qualityTier ?? 'auto',
      osReducedMotion || next.reducedMotion
    );
    applyEffectiveEmotion();
    syncEngineLifecycle();

    if (
      next.muted ||
      next.proactiveEnabled === false ||
      next.mode === 'quiet' ||
      next.mode === 'focus' ||
      next.mode === 'hidden'
    ) {
      hideBubble();
    }
  });

  const unsubState = window.petAPI?.onStateChanged((state: string) => {
    if (moodTimeout) {
      clearTimeout(moodTimeout);
      moodTimeout = null;
    }
    currentEmotion = mapCharacterStateToEmotion(state);
    applyEffectiveEmotion();
  });

  const unsubMood = window.petAPI?.onMoodChanged((mood: string) => {
    currentEmotion = mapCharacterStateToEmotion(mood);
    applyEffectiveEmotion();
    if (moodTimeout) clearTimeout(moodTimeout);
    moodTimeout = setTimeout(() => {
      currentEmotion = 'idle';
      applyEffectiveEmotion();
      moodTimeout = null;
    }, 3000);
  });

  const unsubBubble = window.petAPI?.onBubbleText((text: string) => {
    if (
      !bubbleEl ||
      !petSettings.visible ||
      petSettings.muted ||
      petSettings.proactiveEnabled === false ||
      petSettings.mode === 'quiet' ||
      petSettings.mode === 'focus' ||
      petSettings.mode === 'hidden'
    ) {
      return;
    }

    const cleanText = text.trim();
    if (!cleanText) return;
    const now = Date.now();
    if (
      cleanText === lastBubbleText &&
      now - lastBubbleAtMs < DUPLICATE_BUBBLE_COOLDOWN_MS &&
      bubbleEl.classList.contains('visible')
    ) {
      return;
    }
    lastBubbleText = cleanText;
    lastBubbleAtMs = now;

    clearBubbleTimers();
    const schedule = resolveBubbleSchedule({
      text: cleanText,
      isSpeech: currentEmotion === 'speaking',
      delayMs: petSettings.bubbleDelayMs,
      durationMs: petSettings.bubbleDurationMs,
    });

    bubbleDelayTimeout = setTimeout(() => {
      bubbleDelayTimeout = null;
      void positionBubbleSmartly().then(() => {
        if (!bubbleEl) return;
        bubbleEl.textContent = cleanText;
        bubbleEl.classList.add('visible');

        bubbleHideTimeout = setTimeout(() => {
          bubbleEl.classList.remove('visible');
          bubbleHideTimeout = null;
        }, schedule.durationMs);
      });
    }, schedule.delayMs);
  });

  const unsubLipSync = window.petAPI?.onLipSync?.((amplitude: number) => {
    if (lipSyncTimeout) clearTimeout(lipSyncTimeout);
    engine.setAudioAmplitude(amplitude);
    if (amplitude <= 0.01) return;
    lipSyncTimeout = setTimeout(() => {
      engine.setAudioAmplitude(0);
      lipSyncTimeout = null;
    }, 260);
  });

  window.addEventListener('beforeunload', () => {
    clearBubbleTimers();
    if (moodTimeout) clearTimeout(moodTimeout);
    if (lipSyncTimeout) clearTimeout(lipSyncTimeout);
    unsubSettings?.();
    unsubState?.();
    unsubMood?.();
    unsubBubble?.();
    unsubLipSync?.();
    reducedMotionQuery.removeEventListener('change', onReducedChange);
    document.removeEventListener('visibilitychange', onVisChange);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointerleave', onPointerLeave);
    engine.dispose();
  });
}

init().catch(console.error);
