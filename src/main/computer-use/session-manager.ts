/**
 * Observation Session Manager — Enforces explicit, visible, time-limited
 * screen/window sharing (off by default, auto-expires, pause/stop anytime).
 *
 * @module main/computer-use/session-manager
 */

import type { ObservationSessionState } from '../../shared/types';

const MIN_DURATION_MINUTES = 1;
const MAX_DURATION_MINUTES = 30;

export const OFF_SESSION_STATE: ObservationSessionState = {
  active: false,
  paused: false,
  mode: 'off',
  includeAccessibility: false,
  intervalSeconds: 0,
  capturesCount: 0,
};

export class ObservationSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ObservationSessionError';
  }
}

/**
 * Manages time-limited user-authorized observation sessions.
 */
export class ObservationSessionManager {
  private state: ObservationSessionState = { ...OFF_SESSION_STATE };
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onChanged?: (state: ObservationSessionState) => void;

  constructor(onChanged?: (state: ObservationSessionState) => void) {
    this.onChanged = onChanged;
  }

  private clearTimer(): void {
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  private emit(): void {
    this.onChanged?.({ ...this.state });
  }

  getState(): ObservationSessionState {
    if (this.state.active && this.state.expiresAt && Date.now() >= this.state.expiresAt) {
      return this.stopSession();
    }
    return { ...this.state };
  }

  startSession(params: {
    sourceId: string;
    sourceName: string;
    mode: 'window_session' | 'screen_session';
    durationMinutes: number;
    includeAccessibility: boolean;
    intervalSeconds?: number;
  }): ObservationSessionState {
    if (!params.sourceId.trim()) {
      throw new ObservationSessionError('يجب اختيار نافذة أو شاشة لبدء المشاركة.');
    }

    this.clearTimer();
    const clampedMins = Math.min(
      Math.max(Math.round(params.durationMinutes), MIN_DURATION_MINUTES),
      MAX_DURATION_MINUTES
    );
    const intervalSec =
      typeof params.intervalSeconds === 'number' && params.intervalSeconds > 0
        ? Math.min(Math.max(Math.round(params.intervalSeconds), 5), 120)
        : 0;
    const now = Date.now();
    const durationMs = clampedMins * 60_000;

    this.state = {
      active: true,
      paused: false,
      mode: params.mode,
      sourceId: params.sourceId,
      sourceName: params.sourceName,
      includeAccessibility: Boolean(params.includeAccessibility),
      intervalSeconds: intervalSec,
      capturesCount: 0,
      startedAt: now,
      expiresAt: now + durationMs,
    };

    this.expiryTimer = setTimeout(() => {
      this.stopSession();
    }, durationMs);

    this.emit();
    return this.getState();
  }

  pauseSession(): ObservationSessionState {
    const current = this.getState();
    if (!current.active) return current;
    this.state = { ...this.state, paused: true };
    this.emit();
    return this.getState();
  }

  resumeSession(): ObservationSessionState {
    const current = this.getState();
    if (!current.active) return current;
    this.state = { ...this.state, paused: false };
    this.emit();
    return this.getState();
  }

  stopSession(): ObservationSessionState {
    this.clearTimer();
    this.state = { ...OFF_SESSION_STATE };
    this.emit();
    return { ...this.state };
  }

  recordFrameCaptured(): void {
    if (this.state.active) {
      this.state = {
        ...this.state,
        lastCaptureAt: Date.now(),
        capturesCount: (this.state.capturesCount ?? 0) + 1,
      };
      this.emit();
    }
  }

  /**
   * Ensure a session is active, unpaused, unexpired, and authorized for `sourceId`.
   */
  assertActiveCaptureAllowed(sourceId?: string): ObservationSessionState {
    const current = this.getState();
    if (!current.active) {
      throw new ObservationSessionError('جلسة مشاركة الشاشة غير نشطة. ابدأ جلسة أو التقط لقطة واحدة صريحة.');
    }
    if (current.paused) {
      throw new ObservationSessionError('مشاركة الشاشة متوقفة مؤقتاً (Paused). استأنف المشاركة أولاً.');
    }
    if (sourceId && current.sourceId && sourceId !== current.sourceId) {
      throw new ObservationSessionError('المصدر المطلوب لا يطابق النافذة أو الشاشة المصرح بمشاركتها.');
    }
    return current;
  }

  dispose(): void {
    this.clearTimer();
  }
}
