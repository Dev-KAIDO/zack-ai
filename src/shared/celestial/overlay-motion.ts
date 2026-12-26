/**
 * Pure Desktop Overlay Framing, Bounded Patrol Motion & Smart Bubble Logic
 *
 * Shared deterministically between Main Process (`pet-window`, `pet-handlers`),
 * Pet Overlay Renderer (`src/pet/main.ts`), and Vitest unit tests.
 *
 * @module shared/celestial/overlay-motion
 */

import type {
  PatrolRangePreset,
  PatrolSpeedPreset,
  PetSettings,
  PetSizePreset,
} from '../types';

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
export const DEFAULT_PATROL_RANGE: PatrolRangePreset = 'wide';
export const DEFAULT_PATROL_SPEED: PatrolSpeedPreset = 'normal';
export const DEFAULT_PATROL_REST_MS = 4500;
export const DEFAULT_BUBBLE_DELAY_MS = 260;
export const DEFAULT_BUBBLE_DURATION_MS = 4200;
export const MANUAL_INTERACTION_PRIORITY_MS = 25_000;

const OVERLAY_METRICS_TABLE: Record<PetSizePreset, OverlayWindowMetrics> = {
  xs: {
    preset: 'xs',
    windowWidth: 224,
    windowHeight: 236,
    orbHitRadiusPx: 54,
    fallbackOrbPx: 74,
    cameraDistanceFactor: 1.44,
  },
  small: {
    preset: 'small',
    windowWidth: 280,
    windowHeight: 296,
    orbHitRadiusPx: 70,
    fallbackOrbPx: 96,
    cameraDistanceFactor: 1.44,
  },
  medium: {
    preset: 'medium',
    windowWidth: 336,
    windowHeight: 356,
    orbHitRadiusPx: 88,
    fallbackOrbPx: 122,
    cameraDistanceFactor: 1.44,
  },
  large: {
    preset: 'large',
    windowWidth: 408,
    windowHeight: 428,
    orbHitRadiusPx: 108,
    fallbackOrbPx: 150,
    cameraDistanceFactor: 1.44,
  },
};

export function normalizePetSizePreset(size?: string | null): PetSizePreset {
  if (size === 'xs' || size === 'small' || size === 'large' || size === 'medium') {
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

function rectsOverlap(a: WorkAreaRect, b: WorkAreaRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Compute deterministic, workArea-bounded patrol waypoints.
 * - `'wide'` (default): distributes safe zones across all quadrants/edges of the active display
 * - `'balanced'`: covers broad lateral/vertical lanes (~55% span)
 * - `'anchored'`: stays within gentle proximity of saved resting anchor
 */
export function computeSafePatrolWaypoints(params: {
  anchorX: number;
  anchorY: number;
  winWidth: number;
  winHeight: number;
  workArea: WorkAreaRect;
  patrolRange?: PatrolRangePreset;
  exclusionZones?: WorkAreaRect[];
}): Array<{ x: number; y: number }> {
  const {
    anchorX,
    anchorY,
    winWidth,
    winHeight,
    workArea,
    patrolRange = DEFAULT_PATROL_RANGE,
    exclusionZones = [],
  } = params;
  const [homeX, homeY] = clampOverlayToWorkArea(anchorX, anchorY, winWidth, winHeight, workArea);

  const marginX = Math.max(12, Math.round(workArea.width * 0.015));
  const marginY = Math.max(12, Math.round(workArea.height * 0.02));
  const minSafeX = workArea.x + marginX;
  const maxSafeX = Math.max(minSafeX, workArea.x + workArea.width - winWidth - marginX);
  const minSafeY = workArea.y + marginY;
  const maxSafeY = Math.max(minSafeY, workArea.y + workArea.height - winHeight - marginY);
  const spanX = Math.max(0, maxSafeX - minSafeX);
  const spanY = Math.max(0, maxSafeY - minSafeY);

  let rawCandidates: Array<{ x: number; y: number }>;

  if (patrolRange === 'anchored') {
    const centerScreenX = workArea.x + workArea.width / 2;
    const petCenterX = homeX + winWidth / 2;
    const dirX = petCenterX >= centerScreenX ? -1 : 1;
    const maxShiftX = Math.min(126, Math.round(workArea.width * 0.1));
    const maxShiftY = Math.min(34, Math.round(workArea.height * 0.04));
    const onLowerHalf = homeY + winHeight / 2 >= workArea.y + workArea.height / 2;
    const dirY = onLowerHalf ? -1 : 1;

    rawCandidates = [
      { x: homeX, y: homeY },
      { x: homeX + dirX * Math.round(maxShiftX * 0.65), y: homeY + dirY * Math.round(maxShiftY * 0.45) },
      { x: homeX + dirX * maxShiftX, y: homeY },
      { x: homeX + dirX * Math.round(maxShiftX * 0.4), y: homeY + dirY * maxShiftY },
    ];
  } else if (patrolRange === 'balanced') {
    const midX = minSafeX + Math.round(spanX * 0.5);
    const midY = minSafeY + Math.round(spanY * 0.48);
    const altX =
      homeX > midX ? minSafeX + Math.round(spanX * 0.35) : minSafeX + Math.round(spanX * 0.68);
    rawCandidates = [
      { x: homeX, y: homeY },
      { x: maxSafeX, y: midY },
      { x: altX, y: minSafeY + Math.round(spanY * 0.12) },
      { x: altX, y: maxSafeY },
      { x: midX, y: homeY },
    ];
  } else {
    // Wide autonomous patrol: calm deterministic coverage across all safe corners, lanes, and vertical zones
    const q1X = minSafeX + Math.round(spanX * 0.24);
    const midX = minSafeX + Math.round(spanX * 0.5);
    const q3X = minSafeX + Math.round(spanX * 0.76);
    const upperY = minSafeY + Math.round(spanY * 0.08);
    const midY = minSafeY + Math.round(spanY * 0.46);
    const lowerMidY = minSafeY + Math.round(spanY * 0.72);
    rawCandidates = [
      { x: homeX, y: homeY },
      { x: maxSafeX, y: midY },
      { x: maxSafeX, y: minSafeY },
      { x: q3X, y: upperY },
      { x: midX, y: minSafeY },
      { x: minSafeX, y: minSafeY },
      { x: q1X, y: upperY },
      { x: minSafeX, y: midY },
      { x: minSafeX, y: maxSafeY },
      { x: midX, y: maxSafeY },
      { x: maxSafeX, y: lowerMidY },
    ];
  }

  const deduped: Array<{ x: number; y: number }> = [];
  for (const pt of rawCandidates) {
    const [cx, cy] = clampOverlayToWorkArea(pt.x, pt.y, winWidth, winHeight, workArea);
    if (patrolRange !== 'anchored') {
      // Keep points inside inner margin when monitor dimensions allow
      const paddedX = Math.min(Math.max(cx, minSafeX), maxSafeX);
      const paddedY = Math.min(Math.max(cy, minSafeY), maxSafeY);
      const box = { x: paddedX, y: paddedY, width: winWidth, height: winHeight };
      if (exclusionZones.some((z) => rectsOverlap(box, z))) continue;
      if (!deduped.some((p) => p.x === paddedX && p.y === paddedY)) {
        deduped.push({ x: paddedX, y: paddedY });
      }
      continue;
    }
    if (!deduped.some((p) => p.x === cx && p.y === cy)) {
      deduped.push({ x: cx, y: cy });
    }
  }

  if (deduped.length === 0) {
    deduped.push({ x: homeX, y: homeY });
  }
  return deduped;
}

/**
 * Pick the next varied, deterministic patrol destination while avoiding immediate
 * backtracking or repeating recently visited spots across the workArea.
 */
export function selectNextPatrolTarget(params: {
  currentPos: { x: number; y: number };
  waypoints: Array<{ x: number; y: number }>;
  recentKeys?: string[];
  stepCount?: number;
  minHopPx?: number;
}): { target: { x: number; y: number }; nextRecentKeys: string[] } {
  const { currentPos, waypoints, recentKeys = [], stepCount = 0, minHopPx = 80 } = params;
  if (waypoints.length === 0) {
    return { target: { ...currentPos }, nextRecentKeys: recentKeys.slice(0, 3) };
  }

  const keyOf = (p: { x: number; y: number }) => `${p.x},${p.y}`;
  const farCandidates = waypoints.filter(
    (wp) => Math.hypot(wp.x - currentPos.x, wp.y - currentPos.y) >= minHopPx
  );
  const nonZeroCandidates =
    farCandidates.length > 0
      ? farCandidates
      : waypoints.filter((wp) => Math.hypot(wp.x - currentPos.x, wp.y - currentPos.y) >= 4);

  const pool = nonZeroCandidates.length > 0 ? nonZeroCandidates : waypoints;
  const freshPool = pool.filter((wp) => !recentKeys.includes(keyOf(wp)));
  const activePool = freshPool.length > 0 ? freshPool : pool;

  // Deterministic cross-desktop ordering: sort descending/mixed by distance, pick with coprime stride
  const ranked = [...activePool].sort(
    (a, b) =>
      Math.hypot(b.x - currentPos.x, b.y - currentPos.y) -
      Math.hypot(a.x - currentPos.x, a.y - currentPos.y)
  );
  const topBand = Math.max(1, Math.min(ranked.length, Math.ceil(ranked.length * 0.65)));
  const pickIdx = (Math.abs(stepCount) * 3 + 1) % topBand;
  const target = ranked[pickIdx] ?? ranked[0];
  const targetKey = keyOf(target);
  const nextRecentKeys = [targetKey, ...recentKeys.filter((k) => k !== targetKey)].slice(0, 3);

  return { target, nextRecentKeys };
}

export function computePatrolGlideDurationMs(
  distancePx: number,
  speed: PatrolSpeedPreset = DEFAULT_PATROL_SPEED
): number {
  const safeDist = Math.max(0, Number.isFinite(distancePx) ? distancePx : 0);
  if (speed === 'slow') {
    return Math.min(6800, Math.max(2200, Math.round(safeDist * 4.2)));
  }
  if (speed === 'lively') {
    return Math.min(3400, Math.max(1050, Math.round(safeDist * 1.65)));
  }
  return Math.min(4800, Math.max(1550, Math.round(safeDist * 2.45)));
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
