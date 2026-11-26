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
});
