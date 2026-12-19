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

export interface ScreenChatContextPayload {
  attached: boolean;
  blockedReason?: 'paused' | 'expired';
  captureId?: string;
  sourceName?: string;
  image?: { mimeType: 'image/png'; dataBase64: string };
  contextBlock?: string;
}

/**
 * Build explicit screen context + multimodal PNG attachment for ongoing chat turns
 * when user explicitly attached a one-time inspection or live observation frame.
 */
export function buildScreenChatContext(params: {
  attachedToChat: boolean;
  latestCapture: CapturedScreenContext | null;
  session: ObservationSessionState;
  now?: number;
}): ScreenChatContextPayload {
  const { attachedToChat, latestCapture, session, now = Date.now() } = params;
  if (!attachedToChat || !latestCapture) {
    return { attached: false };
  }
  if (session.active && session.paused) {
    return { attached: false, blockedReason: 'paused' };
  }
  if (latestCapture.expiresAt && now >= latestCapture.expiresAt) {
    return { attached: false, blockedReason: 'expired' };
  }

  const base64Idx = latestCapture.imageDataUrl.indexOf('base64,');
  const dataBase64 =
    base64Idx !== -1 ? latestCapture.imageDataUrl.slice(base64Idx + 7).trim() : '';

  const modeLabel = session.active
    ? `${session.mode} (active, captures=${session.capturesCount ?? 0})`
    : 'one_time_inspection';

  const uiaElements = latestCapture.accessibilityElements ?? [];
  const uiaSection =
    uiaElements.length > 0
      ? `UI Automation Elements (${uiaElements.length}, passwords redacted=${latestCapture.redactedPasswordFieldsCount ?? 0}):\n${uiaElements
          .slice(0, 35)
          .map(
            (e) =>
              `- [${e.id}] (${e.controlType}) "${e.name}" enabled=${e.isEnabled} bounds=(${e.bounds.x},${e.bounds.y},${e.bounds.width},${e.bounds.height})`
          )
          .join('\n')}`
      : latestCapture.uiaAvailable === false
        ? 'UI Automation tree: Target app exposed no accessible controls (rely honestly on visual inspection and note uncertainty where labels are unclear).'
        : 'UI Automation tree: Not included for this capture (analyze visually from the screenshot).';

  const contextBlock = [
    `Mode: ${modeLabel}`,
    `Source Window/Display: "${latestCapture.sourceName}" (${latestCapture.width}x${latestCapture.height})`,
    `Captured At: ${new Date(latestCapture.capturedAt).toISOString()}`,
    uiaSection,
    'Instructions: Answer user questions about visible UI buttons/options directly in their language. Warn clearly about bundled software, UAC/admin prompts, payments, or credentials, and NEVER claim to execute any click/type/submit/delete action automatically without separate explicit approval.',
  ].join('\n');

  return {
    attached: true,
    captureId: latestCapture.captureId,
    sourceName: latestCapture.sourceName,
    image: dataBase64 ? { mimeType: 'image/png', dataBase64 } : undefined,
    contextBlock,
  };
}

interface ComputerState {
  sources: CaptureSourceInfo[];
  selectedSourceId: string;
  includeAccessibility: boolean;
  durationMinutes: number;
  intervalSeconds: number;
  session: ObservationSessionState;
  latestCapture: CapturedScreenContext | null;
  attachedToChat: boolean;
  pickerOpen: boolean;
  pickerIntent: 'inspect_once' | 'session';
  guidance: ScreenGuidanceResult | null;
  pendingAction: ProposedComputerAction | null;
  actionResult: ComputerActionResult | null;
  isBusy: boolean;
  error: string | null;
  initialized: boolean;

  initialize: () => Promise<void>;
  refreshSources: () => Promise<void>;
  openPicker: (intent?: 'inspect_once' | 'session') => void;
  closePicker: () => void;
  detachFromChat: () => Promise<void>;
  setSelectedSourceId: (sourceId: string) => void;
  setIncludeAccessibility: (val: boolean) => void;
  setDurationMinutes: (mins: number) => void;
  setIntervalSeconds: (seconds: number) => void;
  captureOnce: () => Promise<boolean>;
  startSession: () => Promise<boolean>;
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
  includeAccessibility: true,
  durationMinutes: 5,
  intervalSeconds: 0,
  session: OFF_SESSION,
  latestCapture: null,
  attachedToChat: false,
  pickerOpen: false,
  pickerIntent: 'inspect_once',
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
          ...(session.active
            ? {}
            : prev.session.active
              ? {
                  latestCapture: null,
                  attachedToChat: false,
                  guidance: null,
                  pendingAction: null,
                  actionResult: null,
                }
              : {}),
        }));
      });
    }

    const session = await api.getSessionState();
    set({
      session,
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

  openPicker: (intent = 'inspect_once') => {
    set({ pickerOpen: true, pickerIntent: intent, error: null });
    void get().refreshSources();
  },

  closePicker: () => set({ pickerOpen: false }),

  detachFromChat: async () => {
    const api = window.electronAPI?.computer;
    const { latestCapture, session } = get();
    if (session.active) {
      await get().stopSession();
      return;
    }
    if (api && latestCapture) {
      await api.clearCapture?.(latestCapture.captureId).catch(() => undefined);
    }
    set({
      latestCapture: null,
      attachedToChat: false,
      guidance: null,
      pendingAction: null,
      actionResult: null,
    });
  },

  setSelectedSourceId: (selectedSourceId) => set({ selectedSourceId }),
  setIncludeAccessibility: (includeAccessibility) => set({ includeAccessibility }),
  setDurationMinutes: (durationMinutes) => set({ durationMinutes }),
  setIntervalSeconds: (intervalSeconds) => set({ intervalSeconds }),

  captureOnce: async () => {
    const api = window.electronAPI?.computer;
    const { selectedSourceId, includeAccessibility } = get();
    if (!api || !selectedSourceId) return false;

    set({ isBusy: true, error: null, actionResult: null });
    try {
      const capture = await api.captureOnce(selectedSourceId, includeAccessibility);
      set({
        latestCapture: capture,
        attachedToChat: true,
        guidance: null,
        pendingAction: null,
      });
      return true;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'فشل التقاط اللقطة.' });
      return false;
    } finally {
      set({ isBusy: false });
    }
  },

  startSession: async () => {
    const api = window.electronAPI?.computer;
    const { selectedSourceId, sources, durationMinutes, intervalSeconds, includeAccessibility } =
      get();
    if (!api || !selectedSourceId) return false;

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
      set({
        latestCapture: firstFrame,
        attachedToChat: true,
        guidance: null,
        pendingAction: null,
      });
      return true;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'تعذر بدء جلسة المشاركة.' });
      return false;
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
    set({
      session,
      latestCapture: null,
      attachedToChat: false,
      guidance: null,
      pendingAction: null,
      actionResult: null,
    });
  },

  captureSessionFrame: async () => {
    const api = window.electronAPI?.computer;
    const curSession = get().session;
    if (!api || !curSession.active || curSession.paused) return;

    set({ isBusy: true, error: null, actionResult: null });
    try {
      const capture = await api.captureSessionFrame();
      set({
        latestCapture: capture,
        attachedToChat: true,
        guidance: null,
        pendingAction: null,
      });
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
