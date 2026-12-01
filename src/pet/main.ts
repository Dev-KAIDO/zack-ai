/**
 * Zack AI Desktop Companion Overlay — Unified Three.js Runtime
 *
 * Shares the exact same `CelestialSceneEngine` kernel used in `mainWindow`,
 * rendering transparent-background 3D celestial bodies with speech-reactive
 * atmospheric luminescence, click-to-focus, drag bounds clamping, reduced motion,
 * and automatic 2D spherical fallback (replaces legacy PixiJS cartoon rig).
 *
 * @module pet/main
 */

import {
  getCelestialPreviewImageUrl,
  resolveCelestialTextures,
} from '../renderer/celestial/texture-manifest';
import {
  CelestialSceneEngine,
  mapCharacterStateToEmotion,
} from '../shared/celestial';
import {
  getCharacterProfile,
  normalizeCharacterId,
} from '../shared/characters/catalog';
import type { CompanionEmotion, PetSettings } from '../shared/types';

const DRAG_THRESHOLD_PX = 5;
const PET_HIT_RADIUS_PX = 68;

let currentEmotion: CompanionEmotion = 'idle';
let petSettings: PetSettings = {
  visible: true,
  mode: 'normal',
  muted: false,
  reducedMotion: false,
  activeCharacterId: 'earth',
  qualityTier: 'auto',
};

let isPointerDown = false;
let isDragging = false;
let isInsideHitArea = false;
let dragStartWin = { x: 0, y: 0 };
let dragStartScreen = { x: 0, y: 0 };
let moodTimeout: ReturnType<typeof setTimeout> | null = null;
let bubbleTimeout: ReturnType<typeof setTimeout> | null = null;
let lipSyncTimeout: ReturnType<typeof setTimeout> | null = null;

function isPointInsideSphere(clientX: number, clientY: number): boolean {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  return Math.hypot(clientX - cx, clientY - cy) <= PET_HIT_RADIUS_PX;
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

  const syncEngineLifecycle = () => {
    const hidden = !petSettings.visible || petSettings.mode === 'hidden' || document.hidden;
    engine.setPaused(hidden);
    if (hidden && bubbleEl) {
      bubbleEl.classList.remove('visible');
    }
  };

  const engine = new CelestialSceneEngine({
    characterId: normalizeCharacterId(petSettings.activeCharacterId),
    emotion: currentEmotion,
    qualityTier: petSettings.qualityTier ?? 'balanced',
    reducedMotion: osReducedMotion || petSettings.reducedMotion,
    compact: true,
    transparentBackground: true,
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
      petSettings.qualityTier ?? 'balanced',
      osReducedMotion || petSettings.reducedMotion
    );
  };
  reducedMotionQuery.addEventListener('change', onReducedChange);

  const onVisChange = () => syncEngineLifecycle();
  document.addEventListener('visibilitychange', onVisChange);

  const onResize = () => engine.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', onResize);

  // Pointer hit-testing + click-through transparency + smooth desktop drag
  window.addEventListener('pointermove', (e: PointerEvent) => {
    if (isPointerDown) {
      const dx = e.screenX - dragStartScreen.x;
      const dy = e.screenY - dragStartScreen.y;

      if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        isDragging = true;
        engine.setEmotion('focused');
        document.body.style.cursor = 'grabbing';
      }

      if (isDragging) {
        window.petAPI?.setPosition(dragStartWin.x + dx, dragStartWin.y + dy);
      }
      return;
    }

    const inside = isPointInsideSphere(e.clientX, e.clientY);
    if (inside !== isInsideHitArea) {
      isInsideHitArea = inside;
      if (inside) {
        window.petAPI?.setIgnoreMouseEvents(false);
        document.body.style.cursor = 'grab';
      } else {
        window.petAPI?.setIgnoreMouseEvents(true, { forward: true });
        document.body.style.cursor = 'default';
      }
    }
  });

  window.addEventListener('pointerdown', async (e: PointerEvent) => {
    if (!isPointInsideSphere(e.clientX, e.clientY)) return;
    isPointerDown = true;
    isDragging = false;
    dragStartScreen = { x: e.screenX, y: e.screenY };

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
    }
  };

  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  const unsubSettings = window.petAPI?.onSettingsChanged((next) => {
    const prevChar = petSettings.activeCharacterId;
    petSettings = next;
    if (next.activeCharacterId && next.activeCharacterId !== prevChar) {
      engine.setCharacter(normalizeCharacterId(next.activeCharacterId));
      updateFallbackImage();
    }
    engine.setQuality(
      next.qualityTier ?? 'balanced',
      osReducedMotion || next.reducedMotion
    );
    applyEffectiveEmotion();
    syncEngineLifecycle();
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
      petSettings.muted ||
      petSettings.mode === 'quiet' ||
      petSettings.mode === 'focus' ||
      petSettings.mode === 'hidden'
    ) {
      return;
    }
    bubbleEl.textContent = text;
    bubbleEl.classList.add('visible');
    if (bubbleTimeout) clearTimeout(bubbleTimeout);
    bubbleTimeout = setTimeout(() => {
      bubbleEl.classList.remove('visible');
      bubbleTimeout = null;
    }, 4000);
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
    unsubSettings?.();
    unsubState?.();
    unsubMood?.();
    unsubBubble?.();
    unsubLipSync?.();
    reducedMotionQuery.removeEventListener('change', onReducedChange);
    document.removeEventListener('visibilitychange', onVisChange);
    window.removeEventListener('resize', onResize);
    engine.dispose();
  });
}

init().catch(console.error);
