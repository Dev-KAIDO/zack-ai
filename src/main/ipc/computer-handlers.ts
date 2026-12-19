/**
 * Computer Assistance IPC Handlers — Exposes permission-gated screen capture,
 * session lifecycle, multimodal guidance, and confirmed desktop actions.
 *
 * @module main/ipc/computer-handlers
 */

import { ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { ProposedComputerAction } from '../../shared/types';
import type { ComputerInteractionService } from '../computer-use/service';
import { validateSender } from './validator';

export function setupComputerUseIPC(service: ComputerInteractionService): void {
  ipcMain.handle(IPC.COMPUTER_LIST_SOURCES, async (event) => {
    if (!validateSender(event)) return [];
    return service.listSources();
  });

  ipcMain.handle(IPC.COMPUTER_GET_SESSION, (event) => {
    if (!validateSender(event)) return service.getSessionState();
    return service.getSessionState();
  });

  ipcMain.handle(
    IPC.COMPUTER_CAPTURE_ONCE,
    async (event, sourceId: unknown, includeAccessibility: unknown) => {
      if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
      if (typeof sourceId !== 'string' || !sourceId.trim()) {
        throw new Error('معرّف المصدر غير صالح.');
      }
      return service.captureOnce(sourceId, Boolean(includeAccessibility));
    }
  );

  ipcMain.handle(IPC.COMPUTER_START_SESSION, (event, params: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const p = (params ?? {}) as {
      sourceId?: unknown;
      sourceName?: unknown;
      mode?: unknown;
      durationMinutes?: unknown;
      includeAccessibility?: unknown;
      intervalSeconds?: unknown;
    };
    if (typeof p.sourceId !== 'string' || typeof p.sourceName !== 'string') {
      throw new Error('بيانات جلسة المشاركة غير صالحة.');
    }
    const mode = p.mode === 'screen_session' ? 'screen_session' : 'window_session';
    const durationMinutes =
      typeof p.durationMinutes === 'number' && Number.isFinite(p.durationMinutes)
        ? p.durationMinutes
        : 10;
    const intervalSeconds =
      typeof p.intervalSeconds === 'number' && Number.isFinite(p.intervalSeconds)
        ? p.intervalSeconds
        : 0;

    return service.startSession({
      sourceId: p.sourceId,
      sourceName: p.sourceName,
      mode,
      durationMinutes,
      includeAccessibility: Boolean(p.includeAccessibility),
      intervalSeconds,
    });
  });

  ipcMain.handle(IPC.COMPUTER_PAUSE_SESSION, (event) => {
    if (!validateSender(event)) return service.getSessionState();
    return service.pauseSession();
  });

  ipcMain.handle(IPC.COMPUTER_RESUME_SESSION, (event) => {
    if (!validateSender(event)) return service.getSessionState();
    return service.resumeSession();
  });

  ipcMain.handle(IPC.COMPUTER_STOP_SESSION, (event) => {
    if (!validateSender(event)) return service.getSessionState();
    return service.stopSession();
  });

  ipcMain.handle(IPC.COMPUTER_CAPTURE_SESSION_FRAME, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return service.captureSessionFrame();
  });

  ipcMain.handle(IPC.COMPUTER_ANALYZE_SCREEN, async (event, params: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const p = (params ?? {}) as {
      captureId?: unknown;
      question?: unknown;
      providerId?: unknown;
      model?: unknown;
    };
    if (typeof p.captureId !== 'string' || !p.captureId) {
      throw new Error('معرّف اللقطة مفقود.');
    }
    return service.analyzeScreen({
      captureId: p.captureId,
      question: typeof p.question === 'string' ? p.question : '',
      providerId: typeof p.providerId === 'string' ? p.providerId : undefined,
      model: typeof p.model === 'string' ? p.model : undefined,
    });
  });

  ipcMain.handle(IPC.COMPUTER_EXECUTE_ACTION, async (event, action: unknown) => {
    if (!validateSender(event)) {
      return { actionId: '', ok: false, verified: false, message: 'Unauthorized IPC sender' };
    }
    if (typeof action !== 'object' || action === null) {
      return { actionId: '', ok: false, verified: false, message: 'بيانات الإجراء غير صالحة.' };
    }
    return service.executeApprovedAction(action as ProposedComputerAction);
  });

  ipcMain.handle(IPC.COMPUTER_CLEAR_CAPTURE, (event, captureId: unknown) => {
    if (!validateSender(event)) return;
    service.clearCapture(typeof captureId === 'string' && captureId.trim() ? captureId : undefined);
  });

  log.info('Computer-use IPC handlers registered');
}
