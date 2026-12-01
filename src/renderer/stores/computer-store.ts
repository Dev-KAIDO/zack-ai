/**
 * Computer Assistance Store — Zustand state for capture sources,
 * observation session status, snapshots, guidance, and confirmed actions.
 *
 * @module renderer/stores/computer-store
 */

import { create } from 'zustand';
import type {
  CapturedScreenContext,
  CaptureSourceInfo,
  ComputerActionResult,
  ObservationSessionState,
  ProposedComputerAction,
  ScreenGuidanceResult,
} from '../../shared/types';

const OFF_SESSION: ObservationSessionState = {
  active: false,
  paused: false,
  mode: 'off',
  includeAccessibility: false,
};

interface ComputerState {
  sources: CaptureSourceInfo[];
  selectedSourceId: string;
  includeAccessibility: boolean;
  durationMinutes: number;
  intervalSeconds: number;
  session: ObservationSessionState;
  latestCapture: CapturedScreenContext | null;
  guidance: ScreenGuidanceResult | null;
  pendingAction: ProposedComputerAction | null;
  actionResult: ComputerActionResult | null;
  isBusy: boolean;
  error: string | null;
  initialized: boolean;

  initialize: () => Promise<void>;
  refreshSources: () => Promise<void>;
  setSelectedSourceId: (sourceId: string) => void;
  setIncludeAccessibility: (val: boolean) => void;
  setDurationMinutes: (mins: number) => void;
  setIntervalSeconds: (seconds: number) => void;
  captureOnce: () => Promise<void>;
  startSession: () => Promise<void>;
  pauseSession: () => Promise<void>;
  resumeSession: () => Promise<void>;
  stopSession: () => Promise<void>;
  captureSessionFrame: () => Promise<void>;
  analyzeCurrentCapture: (question: string, options?: { providerId?: string; model?: string }) => Promise<void>;
  setPendingAction: (action: ProposedComputerAction | null) => void;
  executePendingAction: () => Promise<void>;
  clearError: () => void;
}

let listenerRegistered = false;

export const useComputerStore = create<ComputerState>((set, get) => ({
  sources: [],
  selectedSourceId: '',
  includeAccessibility: false,
  durationMinutes: 5,
  intervalSeconds: 0,
  session: OFF_SESSION,
  latestCapture: null,
  guidance: null,
  pendingAction: null,
  actionResult: null,
  isBusy: false,
  error: null,
  initialized: false,

  initialize: async () => {
    const api = window.electronAPI?.computer;
    if (!api) return;

    if (!listenerRegistered) {
      listenerRegistered = true;
      api.onSessionChanged((session) => {
        set((prev) => ({
          session,
          ...(session.active ? {} : { pendingAction: prev.pendingAction }),
        }));
      });
    }

    const [session, sources] = await Promise.all([api.getSessionState(), api.listSources()]);
    set({
      session,
      sources,
      selectedSourceId: get().selectedSourceId || sources[0]?.id || '',
      initialized: true,
    });
  },

  refreshSources: async () => {
    const api = window.electronAPI?.computer;
    if (!api) return;
    const sources = await api.listSources();
    const currentId = get().selectedSourceId;
    const stillExists = sources.some((s) => s.id === currentId);
    set({
      sources,
      selectedSourceId: stillExists ? currentId : sources[0]?.id ?? '',
    });
  },

  setSelectedSourceId: (selectedSourceId) => set({ selectedSourceId }),
  setIncludeAccessibility: (includeAccessibility) => set({ includeAccessibility }),
  setDurationMinutes: (durationMinutes) => set({ durationMinutes }),
  setIntervalSeconds: (intervalSeconds) => set({ intervalSeconds }),

  captureOnce: async () => {
    const api = window.electronAPI?.computer;
    const { selectedSourceId, includeAccessibility } = get();
    if (!api || !selectedSourceId) return;

    set({ isBusy: true, error: null, actionResult: null });
    try {
      const capture = await api.captureOnce(selectedSourceId, includeAccessibility);
      set({ latestCapture: capture, guidance: null, pendingAction: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'فشل التقاط اللقطة.' });
    } finally {
      set({ isBusy: false });
    }
  },

  startSession: async () => {
    const api = window.electronAPI?.computer;
    const { selectedSourceId, sources, durationMinutes, intervalSeconds, includeAccessibility } =
      get();
    if (!api || !selectedSourceId) return;

    const src = sources.find((s) => s.id === selectedSourceId);
    const mode = src?.type === 'screen' ? 'screen_session' : 'window_session';

    set({ isBusy: true, error: null });
    try {
      const session = await api.startSession({
        sourceId: selectedSourceId,
        sourceName: src?.name ?? selectedSourceId,
        mode,
        durationMinutes,
        includeAccessibility,
        intervalSeconds,
      });
      set({ session });
      const firstFrame = await api.captureSessionFrame();
      set({ latestCapture: firstFrame, guidance: null, pendingAction: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'تعذر بدء جلسة المشاركة.' });
    } finally {
      set({ isBusy: false });
    }
  },

  pauseSession: async () => {
    const api = window.electronAPI?.computer;
    if (!api) return;
    const session = await api.pauseSession();
    set({ session });
  },

  resumeSession: async () => {
    const api = window.electronAPI?.computer;
    if (!api) return;
    const session = await api.resumeSession();
    set({ session });
  },

  stopSession: async () => {
    const api = window.electronAPI?.computer;
    if (!api) return;
    const session = await api.stopSession();
    set({ session, pendingAction: null });
  },

  captureSessionFrame: async () => {
    const api = window.electronAPI?.computer;
    if (!api) return;

    set({ isBusy: true, error: null, actionResult: null });
    try {
      const capture = await api.captureSessionFrame();
      set({ latestCapture: capture, guidance: null, pendingAction: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'تعذر التقاط إطار الجلسة.' });
    } finally {
      set({ isBusy: false });
    }
  },

  analyzeCurrentCapture: async (question, options) => {
    const api = window.electronAPI?.computer;
    const { latestCapture } = get();
    if (!api || !latestCapture) return;

    set({ isBusy: true, error: null, actionResult: null });
    try {
      const guidance = await api.analyzeScreen({
        captureId: latestCapture.captureId,
        question,
        providerId: options?.providerId,
        model: options?.model,
      });
      set({
        guidance,
        pendingAction: guidance.proposedAction ?? null,
      });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'تعذر تحليل اللقطة.' });
    } finally {
      set({ isBusy: false });
    }
  },

  setPendingAction: (pendingAction) => set({ pendingAction, actionResult: null }),

  executePendingAction: async () => {
    const api = window.electronAPI?.computer;
    const { pendingAction } = get();
    if (!api || !pendingAction) return;

    set({ isBusy: true, error: null });
    try {
      const result = await api.executeApprovedAction(pendingAction);
      set((s) => ({
        actionResult: result,
        pendingAction: null,
        latestCapture: result.postActionCapture ?? s.latestCapture,
      }));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'تعذر تنفيذ الإجراء.' });
    } finally {
      set({ isBusy: false });
    }
  },

  clearError: () => set({ error: null }),
}));
