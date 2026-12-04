import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  ipcMain: { on: vi.fn(), handle: vi.fn() },
  screen: {
    getDisplayNearestPoint: vi.fn(),
    getPrimaryDisplay: vi.fn(),
  },
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { clampPetCoordinates } from '../../src/main/ipc/pet-handlers';
import {
  computeSafePatrolWaypoints,
  computeSmartBubbleLayout,
  isAutonomousMovementAllowed,
  MANUAL_INTERACTION_PRIORITY_MS,
  resolveBubbleSchedule,
  resolvePetWindowMetrics,
} from '../../src/shared/celestial';
import { DEFAULT_PET_SETTINGS } from '../../src/main/storage/preferences-store';

describe('clampPetCoordinates (Multi-monitor & workArea bounds)', () => {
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

  it('scales overlay dimensions and keeps bounded patrol zones inside workArea', () => {
    const small = resolvePetWindowMetrics('small');
    const med = resolvePetWindowMetrics('medium');
    const large = resolvePetWindowMetrics('large');
    expect(small.windowWidth).toBeLessThan(med.windowWidth);
    expect(med.windowWidth).toBeLessThan(large.windowWidth);
    expect(small.orbHitRadiusPx).toBeLessThan(large.orbHitRadiusPx);

    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    const anchorX = 1560;
    const anchorY = 660;
    const waypoints = computeSafePatrolWaypoints({
      anchorX,
      anchorY,
      winWidth: med.windowWidth,
      winHeight: med.windowHeight,
      workArea,
    });
    expect(waypoints.length).toBeGreaterThanOrEqual(2);
    for (const pt of waypoints) {
      expect(pt.x).toBeGreaterThanOrEqual(workArea.x);
      expect(pt.y).toBeGreaterThanOrEqual(workArea.y);
      expect(pt.x + med.windowWidth).toBeLessThanOrEqual(workArea.x + workArea.width);
      expect(pt.y + med.windowHeight).toBeLessThanOrEqual(workArea.y + workArea.height);
      // Stays near companion edge without jumping to center screen
      expect(Math.hypot(pt.x - anchorX, pt.y - anchorY)).toBeLessThanOrEqual(160);
    }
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

    // Dragging or recent manual drag pauses autonomous movement immediately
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

    // Focus, Quiet, Hidden, ReducedMotion, or user toggle off suppress autonomous drift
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

    const flushRight = computeSmartBubbleLayout({
      bounds: { x: 1584, y: 660, width: 336, height: 356 },
      workArea,
      orbHitRadiusPx: 72,
    });
    expect(flushRight.placement).toBe('top');
    expect(flushRight.horizontalAlign).toBe('end');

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
});
