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

import { clampPetCoordinates } from '../../src/main/ipc/pet-handlers';
import {
  computePatrolGlideDurationMs,
  computeSafePatrolWaypoints,
  computeSmartBubbleLayout,
  isAutonomousMovementAllowed,
  MANUAL_INTERACTION_PRIORITY_MS,
  resolveBubbleSchedule,
  resolvePetWindowMetrics,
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
    const small = resolvePetWindowMetrics('small');
    const med = resolvePetWindowMetrics('medium');
    const large = resolvePetWindowMetrics('large');
    expect(small.windowWidth).toBeLessThan(med.windowWidth);
    expect(med.windowWidth).toBeLessThan(large.windowWidth);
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
});
