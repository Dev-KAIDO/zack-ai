/**
 * Pure Desktop Overlay Framing, Bounded Patrol Motion & Smart Bubble Logic
 *
 * Shared deterministically between Main Process (`pet-window`, `pet-handlers`),
 * Pet Overlay Renderer (`src/pet/main.ts`), and Vitest unit tests.
 *
 * @module shared/celestial/overlay-motion
 */

import type { PetSettings, PetSizePreset } from '../types';

export interface WorkAreaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayWindowMetrics {
  preset: PetSizePreset;
  windowWidth: number;
  windowHeight: number;
  orbHitRadiusPx: number;
  fallbackOrbPx: number;
  cameraDistanceFactor: number;
}

export interface SmartBubbleLayout {
  placement: 'top' | 'bottom';
  horizontalAlign: 'center' | 'start' | 'end';
  maxWidthPx: number;
  verticalAnchorCss: string;
}

export const DEFAULT_PET_SIZE: PetSizePreset = 'medium';
export const DEFAULT_BUBBLE_DELAY_MS = 260;
export const DEFAULT_BUBBLE_DURATION_MS = 4200;
export const MANUAL_INTERACTION_PRIORITY_MS = 25_000;

const OVERLAY_METRICS_TABLE: Record<PetSizePreset, OverlayWindowMetrics> = {
  small: {
    preset: 'small',
    windowWidth: 280,
    windowHeight: 296,
    orbHitRadiusPx: 56,
    fallbackOrbPx: 96,
    cameraDistanceFactor: 1.44,
  },
  medium: {
    preset: 'medium',
    windowWidth: 336,
    windowHeight: 356,
    orbHitRadiusPx: 72,
    fallbackOrbPx: 122,
    cameraDistanceFactor: 1.44,
  },
  large: {
    preset: 'large',
    windowWidth: 408,
    windowHeight: 428,
    orbHitRadiusPx: 90,
    fallbackOrbPx: 150,
    cameraDistanceFactor: 1.44,
  },
};

export function normalizePetSizePreset(size?: string | null): PetSizePreset {
  if (size === 'small' || size === 'large' || size === 'medium') {
    return size;
  }
  return DEFAULT_PET_SIZE;
}

export function resolvePetWindowMetrics(size?: PetSizePreset | string | null): OverlayWindowMetrics {
  return OVERLAY_METRICS_TABLE[normalizePetSizePreset(size)];
}

/**
 * Clamp overlay coordinates strictly inside a display's `workArea`.
 */
export function clampOverlayToWorkArea(
  x: number,
  y: number,
  winWidth: number,
  winHeight: number,
  workArea: WorkAreaRect
): [number, number] {
  const minX = workArea.x;
  const minY = workArea.y;
  const maxX = Math.max(minX, workArea.x + workArea.width - winWidth);
  const maxY = Math.max(minY, workArea.y + workArea.height - winHeight);
  return [
    Math.min(Math.max(Math.round(x), minX), maxX),
    Math.min(Math.max(Math.round(y), minY), maxY),
  ];
}

/**
 * Compute bounded perimeter patrol waypoints anchored smoothly around the user's
 * resting/saved position so Zack never wanders randomly into screen center over dialogs.
 */
export function computeSafePatrolWaypoints(params: {
  anchorX: number;
  anchorY: number;
  winWidth: number;
  winHeight: number;
  workArea: WorkAreaRect;
}): Array<{ x: number; y: number }> {
  const { anchorX, anchorY, winWidth, winHeight, workArea } = params;
  const [homeX, homeY] = clampOverlayToWorkArea(anchorX, anchorY, winWidth, winHeight, workArea);

  const centerScreenX = workArea.x + workArea.width / 2;
  const petCenterX = homeX + winWidth / 2;
  // Drift toward the safer open interior along the same resting vertical band without crossing center
  const dirX = petCenterX >= centerScreenX ? -1 : 1;
  const maxShiftX = Math.min(126, Math.round(workArea.width * 0.1));
  const maxShiftY = Math.min(34, Math.round(workArea.height * 0.04));

  const onLowerHalf = homeY + winHeight / 2 >= workArea.y + workArea.height / 2;
  const dirY = onLowerHalf ? -1 : 1;

  const candidates = [
    { x: homeX, y: homeY },
    { x: homeX + dirX * Math.round(maxShiftX * 0.65), y: homeY + dirY * Math.round(maxShiftY * 0.45) },
    { x: homeX + dirX * maxShiftX, y: homeY },
    { x: homeX + dirX * Math.round(maxShiftX * 0.4), y: homeY + dirY * maxShiftY },
  ];

  const deduped: Array<{ x: number; y: number }> = [];
  for (const pt of candidates) {
    const [cx, cy] = clampOverlayToWorkArea(pt.x, pt.y, winWidth, winHeight, workArea);
    if (!deduped.some((p) => p.x === cx && p.y === cy)) {
      deduped.push({ x: cx, y: cy });
    }
  }
  return deduped;
}

export function isAutonomousMovementAllowed(params: {
  settings: PetSettings;
  isUserDragging: boolean;
  lastManualInteractionMs: number;
  nowMs: number;
}): boolean {
  const { settings, isUserDragging, lastManualInteractionMs, nowMs } = params;
  if (!settings.visible || settings.reducedMotion) return false;
  if (settings.autonomousMovement === false) return false;
  if (settings.mode === 'focus' || settings.mode === 'quiet' || settings.mode === 'hidden') {
    return false;
  }
  if (isUserDragging) return false;
  if (
    lastManualInteractionMs > 0 &&
    nowMs - lastManualInteractionMs < MANUAL_INTERACTION_PRIORITY_MS
  ) {
    return false;
  }
  return true;
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Determine bubble position inside the transparent overlay window so it clears the
 * companion sphere/corona/eyes AND never clips past the active monitor workArea.
 */
export function computeSmartBubbleLayout(params: {
  bounds: { x: number; y: number; width: number; height: number };
  workArea: WorkAreaRect;
  orbHitRadiusPx: number;
}): SmartBubbleLayout {
  const { bounds, workArea, orbHitRadiusPx } = params;
  const safeClearancePx = Math.round(orbHitRadiusPx * 1.18);
  const centerY = bounds.height / 2;

  const orbScreenTop = bounds.y + (centerY - safeClearancePx);
  const orbScreenBottom = bounds.y + (centerY + safeClearancePx);
  const spaceAbove = orbScreenTop - workArea.y;
  const spaceBelow = workArea.y + workArea.height - orbScreenBottom;

  const nearTopEdge = bounds.y - workArea.y < 36;
  const placement: 'top' | 'bottom' =
    (spaceAbove < 108 || nearTopEdge) && spaceBelow > spaceAbove ? 'bottom' : 'top';

  const maxWidthPx = Math.min(284, Math.max(196, bounds.width - 20));
  const halfBubble = maxWidthPx / 2;
  const centerScreenX = bounds.x + bounds.width / 2;

  let horizontalAlign: 'center' | 'start' | 'end' = 'center';
  if (centerScreenX - halfBubble < workArea.x + 36) {
    horizontalAlign = 'start';
  } else if (centerScreenX + halfBubble > workArea.x + workArea.width - 36) {
    horizontalAlign = 'end';
  }

  // Anchor distance grows strictly away from the sphere center so multi-line text never covers eyes
  const verticalAnchorCss =
    placement === 'top'
      ? `bottom: ${Math.max(8, Math.round(bounds.height - (centerY - safeClearancePx)))}px`
      : `top: ${Math.max(8, Math.round(centerY + safeClearancePx))}px`;

  return {
    placement,
    horizontalAlign,
    maxWidthPx,
    verticalAnchorCss,
  };
}

export function resolveBubbleSchedule(params: {
  text: string;
  isSpeech?: boolean;
  delayMs?: number;
  durationMs?: number;
}): { delayMs: number; durationMs: number } {
  const rawDelay =
    typeof params.delayMs === 'number' && Number.isFinite(params.delayMs)
      ? Math.min(3000, Math.max(0, Math.round(params.delayMs)))
      : DEFAULT_BUBBLE_DELAY_MS;
  const delayMs = params.isSpeech ? Math.min(rawDelay, 90) : rawDelay;

  const baseDuration =
    typeof params.durationMs === 'number' && Number.isFinite(params.durationMs)
      ? Math.min(10_000, Math.max(2000, Math.round(params.durationMs)))
      : DEFAULT_BUBBLE_DURATION_MS;
  const readingBonus = Math.min(2800, Math.round(params.text.trim().length * 22));

  return {
    delayMs,
    durationMs: baseDuration + readingBonus,
  };
}
