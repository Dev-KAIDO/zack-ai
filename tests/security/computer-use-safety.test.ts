import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock('electron', () => ({
  safeStorage: { isEncryptionAvailable: () => true },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  classifyComputerActionRisk,
  ComputerActionSafetyError,
  validateComputerAction,
} from '../../src/main/computer-use/automation-adapter';
import { isExcludedCaptureSource } from '../../src/main/computer-use/screen-capture';
import { ComputerInteractionService } from '../../src/main/computer-use/service';
import { evaluateActionSemanticVerification } from '../../src/main/computer-use/semantic-verifier';
import { ObservationSessionManager } from '../../src/main/computer-use/session-manager';
import { sanitizeUIElements } from '../../src/main/computer-use/ui-automation';
import { ProviderRegistry } from '../../src/main/providers/registry';
import {
  PermissionPolicyService,
  type PermissionsBackend,
} from '../../src/main/security/permission-policy';
import { mapMessagesToGemini } from '../../src/main/providers/adapters/gemini-adapter';
import { buildScreenChatContext } from '../../src/renderer/stores/computer-store';
import type { ProposedComputerAction } from '../../src/shared/types';

describe('Computer-Use Safety & Password Redaction', () => {
  it('redacts IsPassword controls and password-like labels in UI Automation output', () => {
    const result = sanitizeUIElements([
      { name: 'Next >', controlType: 'Button', isEnabled: true, isPassword: false, x: 10, y: 20, width: 80, height: 30 },
      { name: 'MySecret123', controlType: 'Edit', isEnabled: true, isPassword: true, x: 10, y: 60, width: 200, height: 28 },
      { name: 'Enter Password', controlType: 'Edit', isEnabled: true, isPassword: false, x: 10, y: 100, width: 200, height: 28 },
    ]);

    expect(result.redactedPasswordFieldsCount).toBe(2);
    expect(result.elements[0].name).toBe('Next >');
    expect(result.elements[1].isPassword).toBe(true);
    expect(result.elements[1].name).toBe('[REDACTED_PASSWORD_FIELD]');
    expect(result.elements[1].name).not.toContain('MySecret123');
    expect(result.elements[2].isPassword).toBe(true);
    expect(result.elements[2].name).toBe('[REDACTED_PASSWORD_FIELD]');
  });

  it('blocks critical actions, password targets, invalid click bounds, and bad text inputs', () => {
    expect(() =>
      validateComputerAction({
        id: '1',
        kind: 'click_element',
        riskLevel: 'critical',
        targetSourceId: 'window:1',
        targetWindowName: 'Checkout',
        elementBounds: { x: 10, y: 10, width: 50, height: 20 },
        reason: 'Pay now',
        preview: 'Pay',
      })
    ).toThrow(ComputerActionSafetyError);

    expect(() =>
      validateComputerAction({
        id: '2',
        kind: 'type_text',
        riskLevel: 'medium',
        targetSourceId: 'window:1',
        targetWindowName: 'Login',
        elementName: 'Password',
        isPasswordTarget: true,
        text: 'secret',
        reason: 'Type password',
        preview: 'Type',
      })
    ).toThrow(ComputerActionSafetyError);

    expect(() =>
      validateComputerAction({
        id: '3',
        kind: 'click_element',
        riskLevel: 'medium',
        targetSourceId: 'window:1',
        targetWindowName: 'App',
        elementName: 'Next',
        elementBounds: { x: 0, y: 0, width: 0, height: 0 },
        reason: 'Click Next',
        preview: 'Click',
      })
    ).toThrow(ComputerActionSafetyError);

    expect(() =>
      validateComputerAction({
        id: '4',
        kind: 'click_element',
        riskLevel: 'medium',
        targetSourceId: 'window:1',
        targetWindowName: 'Setup Wizard',
        elementName: 'Install',
        elementBounds: { x: 100, y: 200, width: 80, height: 30 },
        reason: 'Click Install',
        preview: 'Click Install',
      })
    ).not.toThrow();
  });

  it('attaches multimodal PNG inlineData cleanly to Gemini user content', () => {
    const mapped = mapMessagesToGemini(
      [{ id: 'm1', role: 'user', content: 'What is on screen?', timestamp: 1 }],
      'Vision prompt',
      [{ mimeType: 'image/png', dataBase64: 'AAAA' }]
    );

    expect(mapped.contents).toHaveLength(1);
    expect(mapped.contents[0].parts).toEqual([
      { text: 'What is on screen?' },
      { inlineData: { mimeType: 'image/png', data: 'AAAA' } },
    ]);
  });

  it('prevents false-positive verification when wrong window focused, UIA state unchanged, or UIA unavailable (AUD-006)', async () => {
    const sampleAction: ProposedComputerAction = {
      id: 'act-1',
      kind: 'click_element',
      riskLevel: 'medium',
      targetSourceId: 'window:setup',
      targetWindowName: 'Setup Wizard',
      elementName: 'Next >',
      elementBounds: { x: 100, y: 100, width: 80, height: 28 },
      reason: 'Click Next',
      preview: 'CLICK Next >',
    };

    const preTree = [
      { id: 'uia-0', name: 'Next >', controlType: 'Button', bounds: { x: 100, y: 100, width: 80, height: 28 }, isEnabled: true, isPassword: false },
    ];
    const changedTree = [
      { id: 'uia-0', name: 'Finish', controlType: 'Button', bounds: { x: 100, y: 100, width: 80, height: 28 }, isEnabled: true, isPassword: false },
    ];

    // 1. Wrong foreground window -> NOT verified
    const wrongWin = evaluateActionSemanticVerification({
      action: sampleAction,
      preElements: preTree,
      postElements: changedTree,
      foregroundWindowTitle: 'Unrelated Browser Window',
      postCapturePresent: true,
    });
    expect(wrongWin.verified).toBe(false);
    expect(wrongWin.checks.windowFocusMatched).toBe(false);

    // 2. Identical pre/post UIA state -> NOT verified
    const frozenState = evaluateActionSemanticVerification({
      action: sampleAction,
      preElements: preTree,
      postElements: preTree,
      foregroundWindowTitle: 'Setup Wizard v2',
      postCapturePresent: true,
    });
    expect(frozenState.verified).toBe(false);
    expect(frozenState.checks.uiaTreeDeltaDetected).toBe(false);

    // 3. UIA state changed + window matched -> Verified (high confidence)
    const verifiedRes = evaluateActionSemanticVerification({
      action: sampleAction,
      preElements: preTree,
      postElements: changedTree,
      foregroundWindowTitle: 'Setup Wizard v2',
      postCapturePresent: true,
    });
    expect(verifiedRes.verified).toBe(true);
    expect(verifiedRes.confidence).toBe('high');

    // 4. End-to-end ComputerInteractionService check with mocked adapters rejecting frozen state
    const memStore = new Map<string, unknown>();
    const permissions = new PermissionPolicyService({
      get: (k: string) => memStore.get(k),
      set: (k: string, v: unknown) => memStore.set(k, v),
    } as unknown as PermissionsBackend);

    const svc = new ComputerInteractionService({
      permissions,
      providers: new ProviderRegistry(),
      adapters: {
        captureSourceSnapshot: async () => ({
          sourceId: 'window:setup',
          sourceName: 'Setup Wizard',
          imageDataUrl: 'data:image/png;base64,AA==',
          imageBase64: 'AA==',
          width: 800,
          height: 600,
        }),
        inspectWindowAccessibility: async () => ({ elements: preTree, redactedPasswordFieldsCount: 0 }),
        inspectForegroundWindowTitle: async () => 'Setup Wizard',
        runBoundedDesktopAction: async () => ({ ok: true, message: 'Clicked' }),
      },
    });

    await svc.captureOnce('window:setup', true);
    const serviceResult = await svc.executeApprovedAction(sampleAction);
    expect(serviceResult.ok).toBe(true);
    expect(serviceResult.verified).toBe(false);
    expect(serviceResult.verification?.checks.uiaTreeDeltaDetected).toBe(false);
    svc.dispose();
  });

  it('tracks session intervalSeconds bounds and capture counts cleanly (AUD-005)', () => {
    const mgr = new ObservationSessionManager();
    const s = mgr.startSession({
      sourceId: 'window:1',
      sourceName: 'Docs',
      mode: 'window_session',
      durationMinutes: 10,
      includeAccessibility: true,
      intervalSeconds: 30,
    });
    expect(s.intervalSeconds).toBe(30);
    expect(s.capturesCount).toBe(0);

    mgr.recordFrameCaptured();
    expect(mgr.getState().capturesCount).toBe(1);

    const stopped = mgr.stopSession();
    expect(stopped.active).toBe(false);
    expect(stopped.capturesCount).toBe(0);
    mgr.dispose();
  });

  it('blocks UAC, Windows Security, Credential Manager, and sensitive payment controls', () => {
    const blockedTargets: Array<ProposedComputerAction> = [
      {
        id: 'uac-1',
        kind: 'click_element',
        riskLevel: 'medium',
        targetSourceId: 'window:uac',
        targetWindowName: 'User Account Control',
        elementName: 'Yes',
        elementBounds: { x: 100, y: 100, width: 80, height: 30 },
        reason: 'Accept prompt',
        preview: 'Click Yes',
      },
      {
        id: 'cred-1',
        kind: 'click_element',
        riskLevel: 'medium',
        targetSourceId: 'window:cred',
        targetWindowName: 'Credential Manager - Control Panel',
        elementName: 'Show',
        elementBounds: { x: 100, y: 100, width: 60, height: 24 },
        reason: 'Open credential',
        preview: 'Click Show',
      },
      {
        id: 'pay-1',
        kind: 'click_element',
        riskLevel: 'medium',
        targetSourceId: 'window:shop',
        targetWindowName: 'Browser',
        elementName: 'Complete Payment',
        elementBounds: { x: 200, y: 200, width: 120, height: 36 },
        reason: 'Submit checkout',
        preview: 'Click Complete Payment',
      },
    ];

    for (const candidate of blockedTargets) {
      expect(() => validateComputerAction(candidate)).toThrow(ComputerActionSafetyError);
    }
  });

  it('excludes Zack AI / Zack Pet windows, redacts password automationIds, and classifies consequential risks', () => {
    const ownIds = new Set(['window:4242:0']);
    expect(isExcludedCaptureSource({ id: 'window:4242:0', name: 'Any Window' }, ownIds)).toBe(true);
    expect(isExcludedCaptureSource({ id: 'window:1:0', name: 'Zack Pet' }, ownIds)).toBe(true);
    expect(isExcludedCaptureSource({ id: 'window:2:0', name: 'zack ai' }, ownIds)).toBe(true);
    expect(isExcludedCaptureSource({ id: 'window:3:0', name: 'Installer Setup' }, ownIds)).toBe(false);
    expect(isExcludedCaptureSource({ id: 'screen:0:0', name: 'Entire Screen' }, ownIds)).toBe(false);

    const sanitized = sanitizeUIElements([
      { name: '', automationId: 'txtUserPassword', controlType: 'Edit', isEnabled: true, isPassword: false, x: 10, y: 10, width: 140, height: 28 },
      { name: 'Cancel', automationId: 'btnCancel', controlType: 'Button', isEnabled: true, isPassword: false, x: 10, y: 50, width: 80, height: 28 },
    ]);
    expect(sanitized.redactedPasswordFieldsCount).toBe(1);
    expect(sanitized.elements[0].name).toBe('[REDACTED_PASSWORD_FIELD]');
    expect(sanitized.elements[0].automationId).toBeUndefined();
    expect(sanitized.elements[1].automationId).toBe('btnCancel');

    expect(
      classifyComputerActionRisk({
        kind: 'click_element',
        elementName: 'Delete Account',
        reason: 'Remove item',
        preview: 'CLICK Delete Account',
      })
    ).toBe('high');
    expect(
      classifyComputerActionRisk({
        kind: 'focus_window',
        reason: 'Focus',
        preview: 'FOCUS',
      })
    ).toBe('low');

    expect(() =>
      validateComputerAction({
        id: 'self-target',
        kind: 'focus_window',
        riskLevel: 'low',
        targetSourceId: 'window:zack',
        targetWindowName: 'Zack AI',
        reason: 'Self focus',
        preview: 'Focus Zack AI',
      })
    ).toThrow(ComputerActionSafetyError);
  });

  it('purges screen captures on stop/clearCapture, enforces pause, and builds honest chat context (Phase 5)', async () => {
    const memStore = new Map<string, unknown>();
    const permissions = new PermissionPolicyService({
      get: (k: string) => memStore.get(k),
      set: (k: string, v: unknown) => memStore.set(k, v),
    } as unknown as PermissionsBackend);

    const svc = new ComputerInteractionService({
      permissions,
      providers: new ProviderRegistry(),
      adapters: {
        captureSourceSnapshot: async () => ({
          sourceId: 'window:ext',
          sourceName: 'Installer App',
          imageDataUrl: 'data:image/png;base64,QUJDRA==',
          imageBase64: 'QUJDRA==',
          width: 1000,
          height: 700,
        }),
        inspectWindowAccessibility: async () => ({
          elements: [],
          redactedPasswordFieldsCount: 0,
        }),
      },
    });

    // 1. One-time snapshot reports honest UIA unavailability & supports clearCapture
    const snap = await svc.captureOnce('window:ext', true);
    expect(snap.uiaAvailable).toBe(false);
    expect(snap.sessionMode).toBe('one_time');
    expect(typeof snap.expiresAt).toBe('number');

    const chatCtxAttached = buildScreenChatContext({
      attachedToChat: true,
      latestCapture: snap,
      session: svc.getSessionState(),
    });
    expect(chatCtxAttached.attached).toBe(true);
    expect(chatCtxAttached.image?.dataBase64).toBe('QUJDRA==');
    expect(chatCtxAttached.contextBlock).toContain('Target app exposed no accessible controls');

    svc.clearCapture(snap.captureId);
    await expect(
      svc.analyzeScreen({ captureId: snap.captureId, question: 'Explain?' })
    ).rejects.toThrow();

    // 2. Session pause immediately stops capture & blocks chat attachment; stop purges frames
    const session = svc.startSession({
      sourceId: 'window:ext',
      sourceName: 'Installer App',
      mode: 'window_session',
      durationMinutes: 5,
      includeAccessibility: true,
    });
    const frame = await svc.captureSessionFrame();
    const pausedState = svc.pauseSession();
    expect(pausedState.paused).toBe(true);
    await expect(svc.captureSessionFrame()).rejects.toThrow();

    const pausedChatCtx = buildScreenChatContext({
      attachedToChat: true,
      latestCapture: frame,
      session: pausedState,
    });
    expect(pausedChatCtx.attached).toBe(false);
    expect(pausedChatCtx.blockedReason).toBe('paused');

    expect(
      buildScreenChatContext({
        attachedToChat: false,
        latestCapture: frame,
        session,
      }).attached
    ).toBe(false);

    svc.stopSession();
    await expect(
      svc.analyzeScreen({ captureId: frame.captureId, question: 'Explain?' })
    ).rejects.toThrow();
    svc.dispose();
  });
});
