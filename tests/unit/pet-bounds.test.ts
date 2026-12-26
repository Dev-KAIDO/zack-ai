import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  ipcMain: { on: vi.fn(), handle: vi.fn() },
  screen: {
    getDisplayNearestPoint: vi.fn(),
    getPrimaryDisplay: vi.fn(),
  },
}));

vi.mock('electron-store', () => ({
  default: class {
    get() {
      return undefined;
    }
    set() {}
  },
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { clampPetCoordinates, movePetWindowSafely } from '../../src/main/ipc/pet-handlers';
import {
  computePatrolGlideDurationMs,
  computeSafePatrolWaypoints,
  computeSmartBubbleLayout,
  isAutonomousMovementAllowed,
  MANUAL_INTERACTION_PRIORITY_MS,
  resolveBubbleSchedule,
  resolvePetWindowMetrics,
  selectNextPatrolTarget,
} from '../../src/shared/celestial';
import { DEFAULT_PET_SETTINGS } from '../../src/main/storage/preferences-store';

describe('clampPetCoordinates & Wide Autonomous Patrol (Phase 4)', () => {
  it('clamps coordinates inside primary display workArea', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(clampPetCoordinates(-50, -20, 240, 240, workArea)).toEqual([0, 0]);
    expect(clampPetCoordinates(2000, 1200, 240, 240, workArea)).toEqual([1680, 800]);
  });

  it('supports negative coordinates on secondary left monitor', () => {
    const leftMonitor = { x: -1920, y: 0, width: 1920, height: 1080 };
    expect(clampPetCoordinates(-2100, 100, 240, 240, leftMonitor)).toEqual([-1920, 100]);
    expect(clampPetCoordinates(-500, 300, 240, 240, leftMonitor)).toEqual([-500, 300]);
  });

  it('plans wide multi-region waypoints across active workArea while staying strictly inside taskbar margins', () => {
    const med = resolvePetWindowMetrics('medium');
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    const anchorX = 1560;
    const anchorY = 660;

    const wideWaypoints = computeSafePatrolWaypoints({
      anchorX,
      anchorY,
      winWidth: med.windowWidth,
      winHeight: med.windowHeight,
      workArea,
      patrolRange: 'wide',
    });

    expect(wideWaypoints.length).toBeGreaterThanOrEqual(5);
    const minX = Math.min(...wideWaypoints.map((p) => p.x));
    const maxX = Math.max(...wideWaypoints.map((p) => p.x));
    const minY = Math.min(...wideWaypoints.map((p) => p.y));
    const maxY = Math.max(...wideWaypoints.map((p) => p.y));
    expect(maxX - minX).toBeGreaterThan(900);
    expect(maxY - minY).toBeGreaterThan(450);

    for (const pt of wideWaypoints) {
      expect(pt.x).toBeGreaterThanOrEqual(workArea.x);
      expect(pt.y).toBeGreaterThanOrEqual(workArea.y);
      expect(pt.x + med.windowWidth).toBeLessThanOrEqual(workArea.x + workArea.width);
      expect(pt.y + med.windowHeight).toBeLessThanOrEqual(workArea.y + workArea.height);
    }

    const filtered = computeSafePatrolWaypoints({
      anchorX,
      anchorY,
      winWidth: med.windowWidth,
      winHeight: med.windowHeight,
      workArea,
      patrolRange: 'wide',
      exclusionZones: [{ x: 0, y: 0, width: 600, height: 600 }],
    });
    for (const pt of filtered) {
      const overlapsLeftTop =
        pt.x < 600 &&
        pt.x + med.windowWidth > 0 &&
        pt.y < 600 &&
        pt.y + med.windowHeight > 0;
      expect(overlapsLeftTop).toBe(false);
    }

    const anchoredWaypoints = computeSafePatrolWaypoints({
      anchorX,
      anchorY,
      winWidth: med.windowWidth,
      winHeight: med.windowHeight,
      workArea,
      patrolRange: 'anchored',
    });
    for (const pt of anchoredWaypoints) {
      expect(Math.hypot(pt.x - anchorX, pt.y - anchorY)).toBeLessThanOrEqual(160);
    }
  });

  it('scales explicit preset dimensions and distance-based glide duration without hover size coupling', () => {
    const xs = resolvePetWindowMetrics('xs');
    const small = resolvePetWindowMetrics('small');
    const med = resolvePetWindowMetrics('medium');
    const large = resolvePetWindowMetrics('large');
    expect(xs.windowWidth).toBeLessThan(small.windowWidth);
    expect(small.windowWidth).toBeLessThan(med.windowWidth);
    expect(med.windowWidth).toBeLessThan(large.windowWidth);
    expect(xs.orbHitRadiusPx).toBeLessThan(small.orbHitRadiusPx);
    expect(small.orbHitRadiusPx).toBeLessThan(large.orbHitRadiusPx);

    const slowDur = computePatrolGlideDurationMs(1200, 'slow');
    const normalDur = computePatrolGlideDurationMs(1200, 'normal');
    const livelyDur = computePatrolGlideDurationMs(1200, 'lively');
    expect(slowDur).toBeGreaterThan(normalDur);
    expect(normalDur).toBeGreaterThan(livelyDur);
  });

  it('grants priority to manual interaction and respects Focus/Quiet/ReducedMotion modes', () => {
    const now = 100_000;
    expect(
      isAutonomousMovementAllowed({
        settings: DEFAULT_PET_SETTINGS,
        isUserDragging: false,
        lastManualInteractionMs: 0,
        nowMs: now,
      })
    ).toBe(true);

    expect(
      isAutonomousMovementAllowed({
        settings: DEFAULT_PET_SETTINGS,
        isUserDragging: true,
        lastManualInteractionMs: 0,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isAutonomousMovementAllowed({
        settings: DEFAULT_PET_SETTINGS,
        isUserDragging: false,
        lastManualInteractionMs: now - 5000,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isAutonomousMovementAllowed({
        settings: DEFAULT_PET_SETTINGS,
        isUserDragging: false,
        lastManualInteractionMs: now - MANUAL_INTERACTION_PRIORITY_MS - 10,
        nowMs: now,
      })
    ).toBe(true);

    expect(
      isAutonomousMovementAllowed({
        settings: { ...DEFAULT_PET_SETTINGS, mode: 'focus' },
        isUserDragging: false,
        lastManualInteractionMs: 0,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isAutonomousMovementAllowed({
        settings: { ...DEFAULT_PET_SETTINGS, mode: 'quiet' },
        isUserDragging: false,
        lastManualInteractionMs: 0,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isAutonomousMovementAllowed({
        settings: { ...DEFAULT_PET_SETTINGS, reducedMotion: true },
        isUserDragging: false,
        lastManualInteractionMs: 0,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isAutonomousMovementAllowed({
        settings: { ...DEFAULT_PET_SETTINGS, autonomousMovement: false },
        isUserDragging: false,
        lastManualInteractionMs: 0,
        nowMs: now,
      })
    ).toBe(false);
  });

  it('places smart bubbles away from screen edges and companion face with sensible timing', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    const bottomRight = computeSmartBubbleLayout({
      bounds: { x: 1560, y: 660, width: 336, height: 356 },
      workArea,
      orbHitRadiusPx: 72,
    });
    expect(bottomRight.placement).toBe('top');
    expect(['end', 'center']).toContain(bottomRight.horizontalAlign);

    const topLeft = computeSmartBubbleLayout({
      bounds: { x: 4, y: 2, width: 336, height: 356 },
      workArea,
      orbHitRadiusPx: 72,
    });
    expect(topLeft.placement).toBe('bottom');
    expect(topLeft.horizontalAlign).toBe('start');

    const speech = resolveBubbleSchedule({
      text: 'This is a thoughtful spoken companion response.',
      isSpeech: true,
      delayMs: 650,
      durationMs: 4200,
    });
    expect(speech.delayMs).toBeLessThanOrEqual(90);
    expect(speech.durationMs).toBeGreaterThan(4200);
  });

  it('re-clamps cleanly onto remaining primary display after monitor disconnect or resolution shrink', () => {
    const med = resolvePetWindowMetrics('medium');
    const disconnectedSecondaryX = 2400;
    const disconnectedSecondaryY = 480;
    const shrunkPrimaryWorkArea = { x: 0, y: 0, width: 1366, height: 728 };

    const [clampedX, clampedY] = clampPetCoordinates(
      disconnectedSecondaryX,
      disconnectedSecondaryY,
      med.windowWidth,
      med.windowHeight,
      shrunkPrimaryWorkArea
    );

    expect(clampedX).toBe(1366 - med.windowWidth);
    expect(clampedY).toBe(728 - med.windowHeight);

    const postDisconnectWaypoints = computeSafePatrolWaypoints({
      anchorX: clampedX,
      anchorY: clampedY,
      winWidth: med.windowWidth,
      winHeight: med.windowHeight,
      workArea: shrunkPrimaryWorkArea,
      patrolRange: 'wide',
    });

    expect(postDisconnectWaypoints.length).toBeGreaterThanOrEqual(4);
    for (const wp of postDisconnectWaypoints) {
      expect(wp.x).toBeGreaterThanOrEqual(0);
      expect(wp.y).toBeGreaterThanOrEqual(0);
      expect(wp.x + med.windowWidth).toBeLessThanOrEqual(shrunkPrimaryWorkArea.width);
      expect(wp.y + med.windowHeight).toBeLessThanOrEqual(shrunkPrimaryWorkArea.height);
    }
  });

  it('locks preset bounds against Windows DPI creep via setBounds and deduplicates unchanged rounded coords', () => {
    let curBounds = { x: 100, y: 120, width: 336, height: 356 };
    const setPosition = vi.fn((nx: number, ny: number) => {
      curBounds = { ...curBounds, x: nx, y: ny };
    });
    const setBounds = vi.fn((b: { x: number; y: number; width: number; height: number }) => {
      curBounds = { ...b };
    });
    const mockWin = {
      getBounds: () => curBounds,
      setPosition,
      setBounds,
    };

    const p1 = movePetWindowSafely(mockWin, 210.4, 180.2, 336, 356, null);
    expect(p1).toEqual({ x: 210, y: 180 });
    expect(setBounds).toHaveBeenCalledTimes(1);
    expect(setBounds).toHaveBeenLastCalledWith({ x: 210, y: 180, width: 336, height: 356 });
    expect(setPosition).not.toHaveBeenCalled();

    // Same rounded integer coordinate with matching +/-1px DPI rounding -> skipped completely
    curBounds = { x: 210, y: 180, width: 337, height: 357 };
    const p2 = movePetWindowSafely(mockWin, 210.2, 180.4, 336, 356, p1);
    expect(p2).toEqual({ x: 210, y: 180 });
    expect(setBounds).toHaveBeenCalledTimes(1);

    // Moving to a new integer coordinate preserves exact preset width/height without setPosition creep
    const pDpi = movePetWindowSafely(mockWin, 218.2, 188.6, 336, 356, p2);
    expect(pDpi).toEqual({ x: 218, y: 189 });
    expect(setBounds).toHaveBeenCalledTimes(2);
    expect(setBounds).toHaveBeenLastCalledWith({ x: 218, y: 189, width: 336, height: 356 });

    // Genuine larger dimension drift repairs bounds immediately on exact target coordinates
    curBounds = { x: 218, y: 189, width: 360, height: 380 };
    const p3 = movePetWindowSafely(mockWin, 218.0, 189.0, 336, 356, pDpi);
    expect(p3).toEqual({ x: 218, y: 189 });
    expect(setBounds).toHaveBeenCalledTimes(3);
    expect(setBounds).toHaveBeenLastCalledWith({ x: 218, y: 189, width: 336, height: 356 });
  });

  it('selects varied non-repeating destinations across all screen quadrants across DPI scales', () => {
    const med = resolvePetWindowMetrics('medium');
    const workArea125 = { x: 0, y: 0, width: 1536, height: 824 };
    const waypoints = computeSafePatrolWaypoints({
      anchorX: 1176,
      anchorY: 444,
      winWidth: med.windowWidth,
      winHeight: med.windowHeight,
      workArea: workArea125,
      patrolRange: 'wide',
    });

    expect(waypoints.length).toBeGreaterThanOrEqual(8);
    let cur = { x: 1176, y: 444 };
    let recent: string[] = [];
    const visited = new Set<string>();

    for (let step = 0; step < 6; step++) {
      const pick = selectNextPatrolTarget({
        currentPos: cur,
        waypoints,
        recentKeys: recent,
        stepCount: step,
        minHopPx: 200,
      });
      const k = `${pick.target.x},${pick.target.y}`;
      // Never immediately repeat same spot
      expect(k).not.toBe(`${cur.x},${cur.y}`);
      expect(pick.target.x).toBeGreaterThanOrEqual(workArea125.x);
      expect(pick.target.y).toBeGreaterThanOrEqual(workArea125.y);
      expect(pick.target.x + med.windowWidth).toBeLessThanOrEqual(workArea125.width);
      expect(pick.target.y + med.windowHeight).toBeLessThanOrEqual(workArea125.height);
      visited.add(k);
      cur = pick.target;
      recent = pick.nextRecentKeys;
    }

    // Must visit at least 4 distinct desktop zones across 6 steps
    expect(visited.size).toBeGreaterThanOrEqual(4);
  });
});
