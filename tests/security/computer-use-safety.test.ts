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
  ComputerActionSafetyError,
  validateComputerAction,
} from '../../src/main/computer-use/automation-adapter';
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
});
