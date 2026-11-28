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
import { sanitizeUIElements } from '../../src/main/computer-use/ui-automation';
import { mapMessagesToGemini } from '../../src/main/providers/adapters/gemini-adapter';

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
});
