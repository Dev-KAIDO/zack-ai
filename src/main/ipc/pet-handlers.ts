/**
 * Pet IPC Handlers — Positioning, bounds clamping, companion controls, and focus.
 *
 * @module main/ipc/pet-handlers
 */

import { BrowserWindow, ipcMain, screen } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import {
  clampOverlayToWorkArea,
  computePatrolGlideDurationMs,
  computeSafePatrolWaypoints,
  DEFAULT_PATROL_RANGE,
  DEFAULT_PATROL_REST_MS,
  DEFAULT_PATROL_SPEED,
  easeInOutCubic,
  isAutonomousMovementAllowed,
  type WorkAreaRect,
} from '../../shared/celestial/overlay-motion';
import type { PatrolMotionState, PetSettings } from '../../shared/types';
import type { PreferencesStore } from '../storage/preferences-store';
import {
  getDefaultPetPosition,
  getPetWindowDimensions,
  resizePetWindowPreservingCenter,
} from '../windows/pet-window';
import { validateSender } from './validator';

/**
 * Clamp requested pet window coordinates to the nearest display work area
 * so the character cannot be dragged off-screen.
 */
export function clampPetCoordinates(
  x: number,
  y: number,
  winWidth: number,
  winHeight: number,
  workArea: WorkAreaRect
): [number, number] {
  return clampOverlayToWorkArea(x, y, winWidth, winHeight, workArea);
}

export interface PetWindowPlacementTarget {
  x: number;
  y: number;
}

/**
 * Move the pet overlay cleanly using `setPosition` whenever its window size
 * already matches the expected preset dimensions, skipping redundant identical
 * integer coordinates to avoid per-tick OS resize/DPI IPC churn.
 */
export function movePetWindowSafely(
  win: Pick<BrowserWindow, 'getBounds' | 'setPosition' | 'setBounds'>,
  targetX: number,
  targetY: number,
  expectedWidth: number,
  expectedHeight: number,
  lastApplied?: PetWindowPlacementTarget | null
): PetWindowPlacementTarget {
  const rx = Math.round(targetX);
  const ry = Math.round(targetY);
  const bounds = win.getBounds();
  // Allow +/-4px tolerance so Windows fractional DPI rounding (e.g. 338x359 vs 336x356) keeps pure setPosition
  const sizeMatches =
    Math.abs(bounds.width - expectedWidth) <= 4 && Math.abs(bounds.height - expectedHeight) <= 4;

  if (sizeMatches && lastApplied && lastApplied.x === rx && lastApplied.y === ry) {
    return lastApplied;
  }

  if (sizeMatches) {
    win.setPosition(rx, ry);
  } else {
    win.setBounds({ x: rx, y: ry, width: expectedWidth, height: expectedHeight });
  }

  return { x: rx, y: ry };
}

/**
 * Broadcast updated pet settings to both main and pet renderers and sync visibility.
 */
export function applyAndBroadcastPetSettings(
  settings: PetSettings,
  mainWindow: BrowserWindow,
  petWindow: BrowserWindow
): void {
  if (!petWindow.isDestroyed()) {
    if (settings.visible) {
      if (!petWindow.isVisible()) petWindow.showInactive();
    } else if (petWindow.isVisible()) {
      petWindow.hide();
    }
    petWindow.webContents.send(IPC.PET_SETTINGS_CHANGED, settings);
  }
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.PET_SETTINGS_CHANGED, settings);
  }
}

/**
 * Register IPC handlers for pet window and companion control operations.
 */
export function setupPetIPC(
  petWindow: BrowserWindow,
  mainWindow: BrowserWindow,
  preferences: PreferencesStore
): void {
  let isUserDragging = false;
  let dragReleaseTimer: ReturnType<typeof setTimeout> | null = null;
  let lastManualInteractionMs = 0;
  let patrolState: PatrolMotionState = 'resting';
  let phaseStartedAtMs = Date.now();
  let restDurationMs = preferences.getPetSettings().patrolRestMs ?? DEFAULT_PATROL_REST_MS;
  let glideDurationMs = 2600;
  let glideStart = { x: 0, y: 0 };
  let glideTarget = { x: 0, y: 0 };
  let waypointIdx = 0;
  let anchorPos: { x: number; y: number } | null = null;
  let lastPlacedPos: PetWindowPlacementTarget | null = null;
  let isPreviewGlide = false;
  let glideTimer: ReturnType<typeof setInterval> | null = null;

  const setPatrolState = (nextState: PatrolMotionState) => {
    const changed = patrolState !== nextState;
    patrolState = nextState;
    phaseStartedAtMs = Date.now();
    if (changed && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC.PET_PATROL_STATE_CHANGED, nextState);
    }
  };

  const stopActiveGlide = (nextState: PatrolMotionState = 'resting') => {
    isPreviewGlide = false;
    lastPlacedPos = null;
    if (glideTimer) {
      clearInterval(glideTimer);
      glideTimer = null;
    }
    setPatrolState(nextState);
  };

  const syncAnchorFromWindowOrPrefs = () => {
    const prefs = preferences.getPetSettings();
    if (prefs.position) {
      anchorPos = { x: prefs.position.x, y: prefs.position.y };
      return;
    }
    if (!petWindow.isDestroyed()) {
      const [wx, wy] = petWindow.getPosition();
      anchorPos = { x: wx, y: wy };
    }
  };
  syncAnchorFromWindowOrPrefs();

  const beginNextPatrolStep = (forcePreview = false): boolean => {
    if (petWindow.isDestroyed()) return false;
    const settings = preferences.getPetSettings();
    const now = Date.now();
    if (forcePreview) {
      if (!settings.visible || settings.mode === 'hidden' || settings.reducedMotion || isUserDragging) {
        return false;
      }
      if (!petWindow.isVisible()) {
        petWindow.showInactive();
      }
    } else if (
      !isAutonomousMovementAllowed({
        settings,
        isUserDragging,
        lastManualInteractionMs,
        nowMs: now,
      })
    ) {
      setPatrolState(isUserDragging ? 'user-dragged' : 'paused');
      return false;
    }

    setPatrolState('preparing');
    const fixedDims = getPetWindowDimensions(settings);
    const bounds = petWindow.getBounds();
    const anchor = anchorPos ?? { x: bounds.x, y: bounds.y };
    const display = screen.getDisplayNearestPoint({
      x: Math.round(anchor.x + fixedDims.width / 2),
      y: Math.round(anchor.y + fixedDims.height / 2),
    });
    const waypoints = computeSafePatrolWaypoints({
      anchorX: anchor.x,
      anchorY: anchor.y,
      winWidth: fixedDims.width,
      winHeight: fixedDims.height,
      workArea: display.workArea,
      patrolRange: settings.patrolRange ?? DEFAULT_PATROL_RANGE,
    });
    if (waypoints.length <= 1) {
      setPatrolState('resting');
      return false;
    }

    waypointIdx = (waypointIdx + 1) % waypoints.length;
    const target = waypoints[waypointIdx];
    const distPx = Math.hypot(target.x - bounds.x, target.y - bounds.y);
    if (distPx < 4) {
      setPatrolState('resting');
      return false;
    }

    isPreviewGlide = forcePreview;
    lastPlacedPos = { x: bounds.x, y: bounds.y };
    setPatrolState('gliding');
    glideStart = { x: bounds.x, y: bounds.y };
    glideTarget = { x: target.x, y: target.y };
    glideDurationMs = computePatrolGlideDurationMs(
      distPx,
      settings.patrolSpeed ?? DEFAULT_PATROL_SPEED
    );

    if (glideTimer) clearInterval(glideTimer);
    glideTimer = setInterval(() => {
      if (petWindow.isDestroyed()) {
        stopActiveGlide('paused');
        return;
      }
      const curSettings = preferences.getPetSettings();
      const tickNow = Date.now();
      const previewStillAllowed =
        isPreviewGlide &&
        curSettings.visible &&
        curSettings.mode !== 'hidden' &&
        !curSettings.reducedMotion &&
        !isUserDragging;
      if (
        !previewStillAllowed &&
        !isAutonomousMovementAllowed({
          settings: curSettings,
          isUserDragging,
          lastManualInteractionMs,
          nowMs: tickNow,
        })
      ) {
        stopActiveGlide(isUserDragging ? 'user-dragged' : 'paused');
        return;
      }

      const dims = getPetWindowDimensions(curSettings);
      const progress = Math.min(1, (tickNow - phaseStartedAtMs) / glideDurationMs);
      const eased = easeInOutCubic(progress);
      const nextX = glideStart.x + (glideTarget.x - glideStart.x) * eased;
      const nextY = glideStart.y + (glideTarget.y - glideStart.y) * eased;
      const curDisplay = screen.getDisplayNearestPoint({
        x: Math.round(nextX + dims.width / 2),
        y: Math.round(nextY + dims.height / 2),
      });
      const [cx, cy] = clampPetCoordinates(nextX, nextY, dims.width, dims.height, curDisplay.workArea);
      lastPlacedPos = movePetWindowSafely(
        petWindow,
        cx,
        cy,
        dims.width,
        dims.height,
        lastPlacedPos
      );

      if (progress >= 1) {
        stopActiveGlide('arrived');
        const baseRest = curSettings.patrolRestMs ?? DEFAULT_PATROL_REST_MS;
        restDurationMs = baseRest + ((waypointIdx * 1100) % 2400);
      }
    }, 28);
    return true;
  };

  const patrolScheduler = setInterval(() => {
    if (petWindow.isDestroyed()) {
      clearInterval(patrolScheduler);
      stopActiveGlide('paused');
      return;
    }
    if (patrolState === 'gliding' || patrolState === 'preparing') return;
    const now = Date.now();
    if (patrolState === 'arrived' && now - phaseStartedAtMs >= 900) {
      setPatrolState('resting');
    }
    if (now - phaseStartedAtMs < restDurationMs) return;
    beginNextPatrolStep();
  }, 1000);

  petWindow.once('closed', () => {
    clearInterval(patrolScheduler);
    if (dragReleaseTimer) clearTimeout(dragReleaseTimer);
    stopActiveGlide();
  });

  ipcMain.on(
    IPC.PET_SET_IGNORE_MOUSE,
    (event, ignore: unknown, options?: unknown) => {
      if (!validateSender(event) || petWindow.isDestroyed()) return;
      if (typeof ignore !== 'boolean') return;

      const forward =
        typeof options === 'object' &&
        options !== null &&
        'forward' in options &&
        typeof (options as { forward?: unknown }).forward === 'boolean'
          ? { forward: (options as { forward: boolean }).forward }
          : undefined;

      petWindow.setIgnoreMouseEvents(ignore, forward);
    }
  );

  ipcMain.on(IPC.PET_MANUAL_INTERACTION, (event) => {
    if (!validateSender(event)) return;
    lastManualInteractionMs = Date.now();
    stopActiveGlide('paused');
  });

  ipcMain.on(IPC.PET_SET_POSITION, (event, x: unknown, y: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }

    isUserDragging = true;
    lastManualInteractionMs = Date.now();
    stopActiveGlide('user-dragged');

    const dims = getPetWindowDimensions(preferences.getPetSettings());
    const display = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
    const [clampedX, clampedY] = clampPetCoordinates(x, y, dims.width, dims.height, display.workArea);
    movePetWindowSafely(petWindow, clampedX, clampedY, dims.width, dims.height);
    anchorPos = { x: clampedX, y: clampedY };
    waypointIdx = 0;
    preferences.updatePetSettings({ position: { x: clampedX, y: clampedY } });
    // Clear active drag flag shortly after stream of move events finishes
    if (dragReleaseTimer) clearTimeout(dragReleaseTimer);
    dragReleaseTimer = setTimeout(() => {
      isUserDragging = false;
      dragReleaseTimer = null;
      setPatrolState('resting');
    }, 450);
  });

  ipcMain.handle(IPC.PET_GET_POSITION, (event) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return [0, 0];
    return petWindow.getPosition();
  });

  ipcMain.handle(IPC.PET_GET_SCREEN_SIZE, (event) => {
    if (!validateSender(event)) return { width: 0, height: 0 };
    const display = screen.getPrimaryDisplay();
    return display.workAreaSize;
  });

  ipcMain.handle(IPC.PET_GET_OVERLAY_CONTEXT, (event) => {
    if (!validateSender(event) || petWindow.isDestroyed()) {
      const workArea = screen.getPrimaryDisplay().workArea;
      return {
        bounds: { x: workArea.x, y: workArea.y, width: 336, height: 356 },
        workArea,
      };
    }
    const bounds = petWindow.getBounds();
    const display = screen.getDisplayMatching(bounds);
    return { bounds, workArea: display.workArea };
  });

  ipcMain.handle(IPC.PET_RESET_POSITION, (event) => {
    if (!validateSender(event)) return [0, 0];
    stopActiveGlide();
    lastManualInteractionMs = Date.now();
    const currentSettings = preferences.getPetSettings();
    const [defaultX, defaultY] = getDefaultPetPosition(currentSettings);
    if (!petWindow.isDestroyed()) {
      petWindow.setPosition(defaultX, defaultY);
    }
    anchorPos = { x: defaultX, y: defaultY };
    waypointIdx = 0;
    const updated = preferences.updatePetSettings({ position: { x: defaultX, y: defaultY } });
    applyAndBroadcastPetSettings(updated, mainWindow, petWindow);
    return [defaultX, defaultY];
  });

  ipcMain.handle(IPC.PET_PREVIEW_MOVEMENT, (event) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return false;
    stopActiveGlide();
    isUserDragging = false;
    lastManualInteractionMs = 0;
    return beginNextPatrolStep(true);
  });

  ipcMain.handle(IPC.PET_GET_SETTINGS, (event) => {
    if (!validateSender(event)) return preferences.getPetSettings();
    return preferences.getPetSettings();
  });

  ipcMain.handle(IPC.PET_GET_PATROL_STATUS, (event) => {
    if (!validateSender(event)) return 'paused';
    return patrolState;
  });

  ipcMain.handle(IPC.PET_UPDATE_SETTINGS, (event, patch: unknown) => {
    if (!validateSender(event)) return preferences.getPetSettings();
    const prev = preferences.getPetSettings();
    const safePatch =
      typeof patch === 'object' && patch !== null ? (patch as Partial<PetSettings>) : {};
    let updated = preferences.updatePetSettings(safePatch);

    if (typeof safePatch.patrolRestMs === 'number' && Number.isFinite(safePatch.patrolRestMs)) {
      restDurationMs = Math.max(1000, Math.min(20000, safePatch.patrolRestMs));
    }

    if (safePatch.petSize && safePatch.petSize !== prev.petSize) {
      const resizedPos = resizePetWindowPreservingCenter(petWindow, updated);
      if (resizedPos) {
        anchorPos = { x: resizedPos[0], y: resizedPos[1] };
        waypointIdx = 0;
        updated = preferences.updatePetSettings({
          position: { x: resizedPos[0], y: resizedPos[1] },
        });
      }
    }

    if (
      updated.autonomousMovement === false ||
      updated.reducedMotion ||
      updated.mode === 'focus' ||
      updated.mode === 'quiet' ||
      updated.mode === 'hidden'
    ) {
      stopActiveGlide('paused');
    }

    applyAndBroadcastPetSettings(updated, mainWindow, petWindow);
    return updated;
  });

  ipcMain.on(IPC.PET_FOCUS_MAIN, (event) => {
    if (!validateSender(event) || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  log.info('Pet IPC handlers registered');
}
