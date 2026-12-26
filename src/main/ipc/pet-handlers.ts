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
  selectNextPatrolTarget,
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
 * Move the pet overlay safely using explicit preset dimensions in `setBounds`
 * whenever integer coordinates change or bounds drift outside 1px fractional DPI
 * inverse rounding.
 *
 * NOTE: On Windows fractional scaling (e.g. 125% DPI), repeated `setPosition()`
 * calls accumulate cumulative +1px width/height creep and trigger DOM resize events,
 * whereas `setBounds({ x, y, width, height })` locks DIP dimensions invariant with
 * zero renderer resize events.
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
  const sizeClose =
    Math.abs(bounds.width - expectedWidth) <= 1 && Math.abs(bounds.height - expectedHeight) <= 1;

  if (sizeClose && lastApplied && lastApplied.x === rx && lastApplied.y === ry) {
    return lastApplied;
  }

  win.setBounds({ x: rx, y: ry, width: expectedWidth, height: expectedHeight });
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
  const initialConfiguredRest = preferences.getPetSettings().patrolRestMs ?? DEFAULT_PATROL_REST_MS;
  let restDurationMs = Math.min(2600, initialConfiguredRest);
  let glideDurationMs = 2200;
  let glideStart = { x: 0, y: 0 };
  let glideTarget = { x: 0, y: 0 };
  let hopCount = 0;
  let recentWaypointKeys: string[] = [];
  let anchorPos: { x: number; y: number } | null = null;
  let lastPlacedPos: PetWindowPlacementTarget | null = null;
  let cachedGlideWorkArea: WorkAreaRect | null = null;
  let isPreviewGlide = false;
  let glideTimer: ReturnType<typeof setTimeout> | null = null;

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
    cachedGlideWorkArea = null;
    if (glideTimer) {
      clearTimeout(glideTimer);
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
    // Resolve active monitor from actual clamped petWindow center so monitor disconnect never anchors off-screen
    const display = screen.getDisplayMatching(bounds);
    const [safeAnchorX, safeAnchorY] = clampPetCoordinates(
      anchorPos?.x ?? bounds.x,
      anchorPos?.y ?? bounds.y,
      fixedDims.width,
      fixedDims.height,
      display.workArea
    );
    anchorPos = { x: safeAnchorX, y: safeAnchorY };

    // Politely avoid sitting directly over a compact non-maximized main window center if outer lanes exist
    let exclusionZones: WorkAreaRect[] | undefined;
    if (!mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      const mb = mainWindow.getBounds();
      const workAreaArea = Math.max(1, display.workArea.width * display.workArea.height);
      const mainArea = mb.width * mb.height;
      if (mainArea <= workAreaArea * 0.68 && mb.width > 120 && mb.height > 120) {
        exclusionZones = [
          {
            x: mb.x + 28,
            y: mb.y + 44,
            width: Math.max(64, mb.width - 56),
            height: Math.max(64, mb.height - 88),
          },
        ];
      }
    }

    const baseWaypoints = computeSafePatrolWaypoints({
      anchorX: safeAnchorX,
      anchorY: safeAnchorY,
      winWidth: fixedDims.width,
      winHeight: fixedDims.height,
      workArea: display.workArea,
      patrolRange: settings.patrolRange ?? DEFAULT_PATROL_RANGE,
      exclusionZones,
    });
    const waypoints =
      baseWaypoints.length >= 3
        ? baseWaypoints
        : computeSafePatrolWaypoints({
            anchorX: safeAnchorX,
            anchorY: safeAnchorY,
            winWidth: fixedDims.width,
            winHeight: fixedDims.height,
            workArea: display.workArea,
            patrolRange: settings.patrolRange ?? DEFAULT_PATROL_RANGE,
          });
    if (waypoints.length <= 1) {
      setPatrolState('resting');
      return false;
    }

    const range = settings.patrolRange ?? DEFAULT_PATROL_RANGE;
    const minHopPx =
      range === 'anchored' ? 24 : Math.max(110, Math.round(display.workArea.width * 0.14));
    const selection = selectNextPatrolTarget({
      currentPos: { x: bounds.x, y: bounds.y },
      waypoints,
      recentKeys: recentWaypointKeys,
      stepCount: hopCount,
      minHopPx,
    });
    recentWaypointKeys = selection.nextRecentKeys;
    hopCount += 1;

    const target = selection.target;
    const distPx = Math.hypot(target.x - bounds.x, target.y - bounds.y);
    if (distPx < 4) {
      setPatrolState('resting');
      return false;
    }

    isPreviewGlide = forcePreview;
    cachedGlideWorkArea = display.workArea;
    lastPlacedPos = { x: bounds.x, y: bounds.y };
    setPatrolState('gliding');
    glideStart = { x: bounds.x, y: bounds.y };
    glideTarget = { x: target.x, y: target.y };
    glideDurationMs = computePatrolGlideDurationMs(
      distPx,
      settings.patrolSpeed ?? DEFAULT_PATROL_SPEED
    );

    if (glideTimer) {
      clearTimeout(glideTimer);
      glideTimer = null;
    }

    const targetStepMs = settings.qualityTier === 'low' ? 33 : 16;

    const scheduleNextTick = (delayMs: number) => {
      glideTimer = setTimeout(runGlideFrame, delayMs);
    };

    const runGlideFrame = () => {
      glideTimer = null;
      if (petWindow.isDestroyed()) {
        stopActiveGlide('paused');
        return;
      }
      const frameWorkStart = Date.now();
      const curSettings = preferences.getPetSettings();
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
          nowMs: frameWorkStart,
        })
      ) {
        stopActiveGlide(isUserDragging ? 'user-dragged' : 'paused');
        return;
      }

      const dims = getPetWindowDimensions(curSettings);
      const progress = Math.min(1, (frameWorkStart - phaseStartedAtMs) / glideDurationMs);
      const eased = easeInOutCubic(progress);
      const nextX = glideStart.x + (glideTarget.x - glideStart.x) * eased;
      const nextY = glideStart.y + (glideTarget.y - glideStart.y) * eased;

      const workArea =
        cachedGlideWorkArea ??
        screen.getDisplayMatching(petWindow.getBounds()).workArea;
      const [cx, cy] = clampPetCoordinates(nextX, nextY, dims.width, dims.height, workArea);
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
        restDurationMs = baseRest + ((hopCount * 750) % 1600);
        return;
      }

      const workElapsed = Date.now() - frameWorkStart;
      scheduleNextTick(Math.max(8, targetStepMs - workElapsed));
    };

    scheduleNextTick(targetStepMs);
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
    if (patrolState === 'arrived' && now - phaseStartedAtMs >= 750) {
      setPatrolState('resting');
    }
    if (now - phaseStartedAtMs < restDurationMs) return;
    beginNextPatrolStep();
  }, 500);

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
    hopCount = 0;
    recentWaypointKeys = [];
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
    const dims = getPetWindowDimensions(currentSettings);
    const [defaultX, defaultY] = getDefaultPetPosition(currentSettings);
    if (!petWindow.isDestroyed()) {
      movePetWindowSafely(petWindow, defaultX, defaultY, dims.width, dims.height);
    }
    anchorPos = { x: defaultX, y: defaultY };
    hopCount = 0;
    recentWaypointKeys = [];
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
      restDurationMs = Math.max(2500, Math.min(30000, safePatch.patrolRestMs));
    }

    if (safePatch.petSize && safePatch.petSize !== prev.petSize) {
      const resizedPos = resizePetWindowPreservingCenter(petWindow, updated);
      if (resizedPos) {
        anchorPos = { x: resizedPos[0], y: resizedPos[1] };
        hopCount = 0;
        recentWaypointKeys = [];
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

  ipcMain.on(IPC.PET_SET_FOCUSABLE, (event, focusable: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    const allowFocus = Boolean(focusable);
    // Do NOT toggle `setFocusable()` dynamically on Windows: toggling WS_EX_NOACTIVATE
    // triggers a WM_STYLECHANGED repaint that flashes a white classic title bar caption!
    if (allowFocus) {
      petWindow.focus();
    } else if (petWindow.isFocused()) {
      petWindow.blur();
    }
  });

  ipcMain.on(IPC.PET_QUICK_PROMPT, (event, rawText: unknown) => {
    if (!validateSender(event)) return;
    if (typeof rawText !== 'string') return;
    const text = rawText.trim().slice(0, 2000);
    if (!text) return;

    stopActiveGlide();
    lastManualInteractionMs = Date.now();

    if (!petWindow.isDestroyed()) {
      petWindow.webContents.send(IPC.STATE_CHANGED, 'thinking');
      petWindow.webContents.send(IPC.BUBBLE_SHOW, 'يفكّر في سؤالك...');
    }
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC.PET_QUICK_PROMPT_RECEIVED, text);
    }
  });

  log.info('Pet IPC handlers registered');
}
