import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ObservationSessionError,
  ObservationSessionManager,
} from '../../src/main/computer-use/session-manager';

describe('ObservationSessionManager', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts off by default and refuses capture until started', () => {
    const mgr = new ObservationSessionManager();
    expect(mgr.getState().active).toBe(false);
    expect(mgr.getState().mode).toBe('off');
    expect(() => mgr.assertActiveCaptureAllowed('window:1')).toThrow(ObservationSessionError);
  });

  it('supports start, pause, resume, source mismatch rejection, and stop', () => {
    const mgr = new ObservationSessionManager();
    const started = mgr.startSession({
      sourceId: 'window:42',
      sourceName: 'Installer',
      mode: 'window_session',
      durationMinutes: 10,
      includeAccessibility: true,
    });

    expect(started.active).toBe(true);
    expect(started.paused).toBe(false);
    expect(mgr.assertActiveCaptureAllowed('window:42').sourceId).toBe('window:42');
    expect(() => mgr.assertActiveCaptureAllowed('window:99')).toThrow(ObservationSessionError);

    mgr.pauseSession();
    expect(() => mgr.assertActiveCaptureAllowed('window:42')).toThrow(ObservationSessionError);

    mgr.resumeSession();
    expect(mgr.assertActiveCaptureAllowed('window:42').paused).toBe(false);

    const stopped = mgr.stopSession();
    expect(stopped.active).toBe(false);
    expect(stopped.mode).toBe('off');
  });

  it('auto-expires when session timer elapses', () => {
    vi.useFakeTimers();
    const mgr = new ObservationSessionManager();
    mgr.startSession({
      sourceId: 'screen:0',
      sourceName: 'Entire Screen',
      mode: 'screen_session',
      durationMinutes: 1,
      includeAccessibility: false,
    });

    expect(mgr.getState().active).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(mgr.getState().active).toBe(false);
  });
});
