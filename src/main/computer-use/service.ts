/**
 * Computer Interaction Service — Coordinates permission-gated screen capture,
 * UI Automation inspection, multimodal AI guidance, and verified desktop actions.
 *
 * @module main/computer-use/service
 */

import crypto from 'crypto';
import log from 'electron-log';
import type {
  CapturedScreenContext,
  CaptureSourceInfo,
  ChatMessage,
  ComputerActionResult,
  ObservationSessionState,
  ProposedComputerAction,
  ScreenGuidanceResult,
} from '../../shared/types';
import type { ProviderRegistry } from '../providers/registry';
import type { ModelRouter } from '../providers/router';
import type { PermissionPolicyService } from '../security/permission-policy';
import {
  classifyComputerActionRisk,
  runBoundedDesktopAction,
  validateComputerAction,
} from './automation-adapter';
import {
  captureSourceSnapshot,
  getOwnWindowSourceIds,
  isExcludedCaptureSource,
  listCaptureSources,
} from './screen-capture';
import {
  evaluateActionSemanticVerification,
  inspectForegroundWindowTitle,
} from './semantic-verifier';
import { ObservationSessionManager } from './session-manager';
import { inspectWindowAccessibility, type UIAInspectionResult } from './ui-automation';

export interface ComputerAdapterOverrides {
  captureSourceSnapshot?: typeof captureSourceSnapshot;
  inspectWindowAccessibility?: (windowTitleHint?: string) => Promise<UIAInspectionResult>;
  inspectForegroundWindowTitle?: () => Promise<string | null>;
  runBoundedDesktopAction?: typeof runBoundedDesktopAction;
}

interface StoredCapture {
  context: CapturedScreenContext;
  imageBase64: string;
}

const MAX_IN_MEMORY_CAPTURES = 3;
const ONE_TIME_CAPTURE_TTL_MS = 10 * 60_000;

function parseGuidanceJson(
  raw: string,
  capture: CapturedScreenContext
): ScreenGuidanceResult {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    const jsonStr = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned;
    const obj = JSON.parse(jsonStr) as {
      summary?: unknown;
      steps?: unknown;
      warnings?: unknown;
      proposedAction?: {
        kind?: unknown;
        elementName?: unknown;
        elementId?: unknown;
        text?: unknown;
        scrollDelta?: unknown;
        reason?: unknown;
      } | null;
    };

    const summary = typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : cleaned;
    const steps = Array.isArray(obj.steps)
      ? obj.steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
    const warnings = Array.isArray(obj.warnings)
      ? obj.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : [];

    let proposedAction: ProposedComputerAction | undefined;
    if (obj.proposedAction && typeof obj.proposedAction === 'object') {
      const p = obj.proposedAction;
      const kind = p.kind;
      if (
        kind === 'focus_window' ||
        kind === 'click_element' ||
        kind === 'type_text' ||
        kind === 'scroll_window'
      ) {
        const matchedElement =
          typeof p.elementId === 'string'
            ? capture.accessibilityElements?.find((el) => el.id === p.elementId)
            : typeof p.elementName === 'string'
              ? capture.accessibilityElements?.find(
                  (el) => el.name.toLowerCase() === p.elementName?.toString().toLowerCase()
                )
              : undefined;

        const actionKind = kind;
        const previewStr = `${kind.toUpperCase()} on "${capture.sourceName}"${
          matchedElement?.name ? ` → [${matchedElement.name}]` : ''
        }`;
        const elementName =
          matchedElement?.name ??
          (typeof p.elementName === 'string' ? p.elementName : undefined);
        const reasonText =
          typeof p.reason === 'string'
            ? p.reason
            : 'إجراء مقترح لمساعدتك في الخطوة التالية.';

        const candidate: ProposedComputerAction = {
          id: crypto.randomUUID(),
          kind: actionKind,
          riskLevel: classifyComputerActionRisk({
            kind: actionKind,
            elementName,
            reason: reasonText,
            preview: previewStr,
          }),
          targetSourceId: capture.sourceId,
          targetWindowName: capture.sourceName,
          elementName,
          elementBounds: matchedElement?.bounds,
          isPasswordTarget: matchedElement?.isPassword ?? false,
          text: typeof p.text === 'string' ? p.text : undefined,
          scrollDelta: typeof p.scrollDelta === 'number' ? p.scrollDelta : undefined,
          reason: reasonText,
          preview: previewStr,
        };

        try {
          validateComputerAction(candidate);
          proposedAction = candidate;
        } catch {
          // Drop any proposed action that fails safety rules (e.g. missing bounds or password target)
          proposedAction = undefined;
        }
      }
    }

    return {
      captureId: capture.captureId,
      summary,
      steps,
      warnings,
      proposedAction,
    };
  } catch {
    return {
      captureId: capture.captureId,
      summary: raw.trim(),
      steps: [],
      warnings: [],
    };
  }
}

export class ComputerInteractionService {
  private readonly sessionManager: ObservationSessionManager;
  private readonly permissions: PermissionPolicyService;
  private readonly providers: ProviderRegistry;
  private readonly router?: ModelRouter;
  private readonly captures = new Map<string, StoredCapture>();
  private readonly captureExpiresAt = new Map<string, number>();
  private readonly sessionCaptureIds = new Set<string>();
  private readonly adapters: Required<ComputerAdapterOverrides>;

  constructor(deps: {
    permissions: PermissionPolicyService;
    providers: ProviderRegistry;
    router?: ModelRouter;
    onSessionChanged?: (state: ObservationSessionState) => void;
    adapters?: ComputerAdapterOverrides;
  }) {
    this.permissions = deps.permissions;
    this.providers = deps.providers;
    this.router = deps.router;
    this.adapters = {
      captureSourceSnapshot: deps.adapters?.captureSourceSnapshot ?? captureSourceSnapshot,
      inspectWindowAccessibility:
        deps.adapters?.inspectWindowAccessibility ?? inspectWindowAccessibility,
      inspectForegroundWindowTitle:
        deps.adapters?.inspectForegroundWindowTitle ?? inspectForegroundWindowTitle,
      runBoundedDesktopAction: deps.adapters?.runBoundedDesktopAction ?? runBoundedDesktopAction,
    };
    this.sessionManager = new ObservationSessionManager((state) => {
      if (!state.active) {
        this.purgeSessionCaptures();
      }
      deps.onSessionChanged?.(state);
    });
  }

  private pruneExpiredCaptures(): void {
    const now = Date.now();
    for (const [id, exp] of this.captureExpiresAt.entries()) {
      if (now >= exp) {
        this.captures.delete(id);
        this.captureExpiresAt.delete(id);
        this.sessionCaptureIds.delete(id);
      }
    }
  }

  private purgeSessionCaptures(): void {
    for (const id of this.sessionCaptureIds) {
      this.captures.delete(id);
      this.captureExpiresAt.delete(id);
    }
    this.sessionCaptureIds.clear();
  }

  private rememberCapture(
    context: CapturedScreenContext,
    imageBase64: string,
    expiresAt: number,
    isSessionCapture: boolean
  ): void {
    this.pruneExpiredCaptures();
    this.captures.set(context.captureId, { context, imageBase64 });
    this.captureExpiresAt.set(context.captureId, expiresAt);
    if (isSessionCapture) {
      this.sessionCaptureIds.add(context.captureId);
    }
    if (this.captures.size > MAX_IN_MEMORY_CAPTURES) {
      const oldestKey = this.captures.keys().next().value;
      if (oldestKey) {
        this.captures.delete(oldestKey);
        this.captureExpiresAt.delete(oldestKey);
        this.sessionCaptureIds.delete(oldestKey);
      }
    }
  }

  clearCapture(captureId?: string): void {
    if (captureId) {
      this.captures.delete(captureId);
      this.captureExpiresAt.delete(captureId);
      this.sessionCaptureIds.delete(captureId);
      return;
    }
    this.captures.clear();
    this.captureExpiresAt.clear();
    this.sessionCaptureIds.clear();
  }

  listSources(): Promise<CaptureSourceInfo[]> {
    return listCaptureSources();
  }

  getSessionState(): ObservationSessionState {
    return this.sessionManager.getState();
  }

  async captureOnce(sourceId: string, includeAccessibility: boolean): Promise<CapturedScreenContext> {
    if (isExcludedCaptureSource({ id: sourceId }, getOwnWindowSourceIds())) {
      throw new Error('لا يمكن التقاط نافذة Zack نفسها لأسباب الخصوصية.');
    }
    const snap = await this.adapters.captureSourceSnapshot(sourceId);
    if (isExcludedCaptureSource({ id: snap.sourceId, name: snap.sourceName }, getOwnWindowSourceIds())) {
      throw new Error('لا يمكن التقاط نافذة Zack نفسها لأسباب الخصوصية.');
    }
    const canInspectWindowUia = includeAccessibility && !snap.sourceId.startsWith('screen:');
    const uia = canInspectWindowUia
      ? await this.adapters.inspectWindowAccessibility(snap.sourceName)
      : undefined;

    const now = Date.now();
    const activeSession = this.sessionManager.getState();
    const expiresAt =
      activeSession.active && activeSession.expiresAt
        ? activeSession.expiresAt
        : now + ONE_TIME_CAPTURE_TTL_MS;

    const context: CapturedScreenContext = {
      captureId: crypto.randomUUID(),
      sourceId: snap.sourceId,
      sourceName: snap.sourceName,
      capturedAt: now,
      imageDataUrl: snap.imageDataUrl,
      width: snap.width,
      height: snap.height,
      accessibilityElements: uia?.elements,
      redactedPasswordFieldsCount: uia?.redactedPasswordFieldsCount,
      uiaAvailable: includeAccessibility ? Boolean(uia && uia.elements.length > 0) : undefined,
      sessionMode: activeSession.active ? activeSession.mode : 'one_time',
      expiresAt,
    };

    this.rememberCapture(context, snap.imageBase64, expiresAt, activeSession.active);
    this.permissions.logAudit({
      category: 'computer_use',
      action: 'capture_once',
      riskLevel: 'low',
      outcome: 'allowed',
      detail: `One-time capture of "${snap.sourceName}" (UIA: ${includeAccessibility ? 'on' : 'off'})`,
    });

    return context;
  }

  startSession(params: {
    sourceId: string;
    sourceName: string;
    mode: 'window_session' | 'screen_session';
    durationMinutes: number;
    includeAccessibility: boolean;
    intervalSeconds?: number;
  }): ObservationSessionState {
    if (
      isExcludedCaptureSource(
        { id: params.sourceId, name: params.sourceName },
        getOwnWindowSourceIds()
      )
    ) {
      throw new Error('لا يمكن بدء مشاركة شاشة على نافذة Zack نفسها.');
    }
    const state = this.sessionManager.startSession(params);
    this.permissions.logAudit({
      category: 'computer_use',
      action: 'session_started',
      riskLevel: 'medium',
      outcome: 'allowed',
      detail: `${params.mode} on "${params.sourceName}" for ${params.durationMinutes}m`,
    });
    return state;
  }

  pauseSession(): ObservationSessionState {
    const state = this.sessionManager.pauseSession();
    this.permissions.logAudit({
      category: 'computer_use',
      action: 'session_paused',
      riskLevel: 'low',
      outcome: 'success',
      detail: state.sourceName ?? 'session',
    });
    return state;
  }

  resumeSession(): ObservationSessionState {
    const state = this.sessionManager.resumeSession();
    this.permissions.logAudit({
      category: 'computer_use',
      action: 'session_resumed',
      riskLevel: 'low',
      outcome: 'success',
      detail: state.sourceName ?? 'session',
    });
    return state;
  }

  stopSession(): ObservationSessionState {
    const prev = this.sessionManager.getState();
    const state = this.sessionManager.stopSession();
    this.clearCapture();
    if (prev.active) {
      this.permissions.logAudit({
        category: 'computer_use',
        action: 'session_stopped',
        riskLevel: 'low',
        outcome: 'success',
        detail: prev.sourceName ?? 'session',
      });
    }
    return state;
  }

  async captureSessionFrame(): Promise<CapturedScreenContext> {
    const session = this.sessionManager.assertActiveCaptureAllowed();
    if (!session.sourceId) {
      throw new Error('لا يوجد مصدر محدد للجلسة.');
    }

    const snap = await this.adapters.captureSourceSnapshot(session.sourceId);
    const canInspectWindowUia =
      session.includeAccessibility && !snap.sourceId.startsWith('screen:');
    const uia = canInspectWindowUia
      ? await this.adapters.inspectWindowAccessibility(snap.sourceName)
      : undefined;

    this.sessionManager.recordFrameCaptured();
    const now = Date.now();
    const expiresAt = session.expiresAt ?? now + ONE_TIME_CAPTURE_TTL_MS;

    const context: CapturedScreenContext = {
      captureId: crypto.randomUUID(),
      sourceId: snap.sourceId,
      sourceName: snap.sourceName,
      capturedAt: now,
      imageDataUrl: snap.imageDataUrl,
      width: snap.width,
      height: snap.height,
      accessibilityElements: uia?.elements,
      redactedPasswordFieldsCount: uia?.redactedPasswordFieldsCount,
      uiaAvailable: session.includeAccessibility ? Boolean(uia && uia.elements.length > 0) : undefined,
      sessionMode: session.mode,
      expiresAt,
    };

    this.rememberCapture(context, snap.imageBase64, expiresAt, true);
    this.permissions.logAudit({
      category: 'computer_use',
      action: 'capture_session_frame',
      riskLevel: 'low',
      outcome: 'allowed',
      detail: `Session capture of "${snap.sourceName}"`,
    });

    return context;
  }

  async analyzeScreen(params: {
    captureId: string;
    question: string;
    providerId?: string;
    model?: string;
  }): Promise<ScreenGuidanceResult> {
    this.pruneExpiredCaptures();
    const stored = this.captures.get(params.captureId);
    if (!stored) {
      throw new Error('انتهت صلاحية اللقطة في الذاكرة. التقط لقطة جديدة أولاً.');
    }

    const uiaSummary = stored.context.accessibilityElements?.length
      ? `Visible UI Automation elements (passwords redacted):\n${stored.context.accessibilityElements
          .slice(0, 30)
          .map((e) => `- [${e.id}] (${e.controlType}) "${e.name}" enabled=${e.isEnabled}`)
          .join('\n')}`
      : 'No UI Automation element tree attached.';

    const systemPrompt = `You are Zack AI's Guided Computer Assistant.
Analyze ONLY the user-provided screenshot of window "${stored.context.sourceName}".

CRITICAL RULES (Master Plan §5.2 - §5.4):
- Identify the current screen/dialog and explain step by step what the user should do.
- NEVER blindly instruct clicking "Next" during installations — carefully inspect and warn about bundled adware/optional offers, UAC/admin permissions, license agreements, payment prompts, or destructive actions.
- If credentials/passwords are needed, clearly tell the user to enter them themselves.
- Respond in the user's language (Arabic if question is Arabic, English if English).
- Return ONLY a JSON object with this exact shape:
{
  "summary": "Clear explanation of what is visible right now",
  "steps": ["Step 1...", "Step 2..."],
  "warnings": ["Any security/consent/bundled-software warning if present, otherwise empty array"],
  "proposedAction": null | {
    "kind": "focus_window" | "click_element" | "scroll_window",
    "elementId": "uia-X from list if clicking a visible button",
    "elementName": "human label",
    "scrollDelta": -3,
    "reason": "why this single step helps"
  }
}`;

    const messages: ChatMessage[] = [
      {
        id: crypto.randomUUID(),
        role: 'user',
        content: `User request: ${params.question.trim() || 'اشرح هذه النافذة وأرشدني للخطوة التالية.'}\n\n${uiaSummary}`,
        timestamp: Date.now(),
      },
    ];

    const useExplicit = Boolean(params.providerId && params.providerId !== 'auto');
    let resText = '';
    let usedProviderId = params.providerId ?? 'auto';

    if (this.router) {
      const routed = await this.router.executeChat(
        {
          messages,
          images: [{ mimeType: 'image/png', dataBase64: stored.imageBase64 }],
          model: useExplicit ? params.model : undefined,
          systemPrompt,
          temperature: 0.2,
          maxTokens: 2048,
        },
        {
          taskType: 'vision',
          requireVision: true,
          preferredProviderId: useExplicit ? params.providerId : undefined,
          preferredModelId: useExplicit ? params.model : undefined,
          modeOverride: useExplicit ? 'manual' : undefined,
        }
      );
      resText = routed.response.text;
      usedProviderId = routed.decision.providerId;
    } else {
      const provider = useExplicit
        ? this.providers.get(params.providerId!)
        : await this.providers.getDefault();

      if (!provider || !(await provider.isConfigured())) {
        throw new Error('يلزم إعداد مفتاح API في الإعدادات لتحليل لقطة الشاشة بالذكاء الاصطناعي.');
      }

      const res = await provider.chat({
        messages,
        images: [{ mimeType: 'image/png', dataBase64: stored.imageBase64 }],
        model: params.model,
        systemPrompt,
        temperature: 0.2,
        maxTokens: 2048,
      });
      resText = res.text;
      usedProviderId = provider.id;
    }

    this.permissions.logAudit({
      category: 'computer_use',
      action: 'analyze_screen',
      riskLevel: 'low',
      outcome: 'success',
      detail: `Analyzed "${stored.context.sourceName}" via ${usedProviderId}`,
    });

    return parseGuidanceJson(resText, stored.context);
  }

  async executeApprovedAction(action: ProposedComputerAction): Promise<ComputerActionResult> {
    this.pruneExpiredCaptures();
    // Verify authorization: either active unpaused session OR matching captured source in memory
    const session = this.sessionManager.getState();
    const matchingCaptures = Array.from(this.captures.values()).filter(
      (c) => c.context.sourceId === action.targetSourceId
    );
    const latestPreCapture = matchingCaptures[matchingCaptures.length - 1]?.context;
    const hasRecentMatchingCapture = Boolean(latestPreCapture);

    if (session.active) {
      this.sessionManager.assertActiveCaptureAllowed(action.targetSourceId);
    } else if (!hasRecentMatchingCapture) {
      this.permissions.logAudit({
        category: 'computer_use',
        action: `blocked_${action.kind}`,
        riskLevel: action.riskLevel,
        outcome: 'denied',
        detail: `No active session or approved capture for ${action.targetWindowName}`,
      });
      return {
        actionId: action.id,
        ok: false,
        verified: false,
        message: 'لا توجد جلسة مشاركة نشطة أو لقطة معتمدة لهذه النافذة.',
      };
    }

    // Obtain pre-action UIA snapshot when enabled or available for semantic comparison (AUD-006)
    let preElements = latestPreCapture?.accessibilityElements;
    if (!preElements || preElements.length === 0) {
      try {
        const preUia = await this.adapters.inspectWindowAccessibility(action.targetWindowName);
        if (preUia.elements.length > 0) preElements = preUia.elements;
      } catch {
        // Proceed cleanly without UIA when unsupported
      }
    }

    let execResult: { ok: boolean; message: string };
    try {
      execResult = await this.adapters.runBoundedDesktopAction(action);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تم رفض الإجراء أمنياً.';
      this.permissions.logAudit({
        category: 'computer_use',
        action: `blocked_${action.kind}`,
        riskLevel: action.riskLevel,
        outcome: 'denied',
        detail: msg,
      });
      return { actionId: action.id, ok: false, verified: false, message: msg };
    }

    this.permissions.logAudit({
      category: 'computer_use',
      action: `execute_${action.kind}`,
      riskLevel: action.riskLevel,
      outcome: execResult.ok ? 'success' : 'error',
      detail: `${action.targetWindowName}${action.elementName ? ` -> ${action.elementName}` : ''}`,
    });

    // Post-action capture + UIA semantic state verification (AUD-006)
    let postActionCapture: CapturedScreenContext | undefined;
    let foregroundTitle: string | null = null;
    if (execResult.ok) {
      try {
        postActionCapture = await this.captureOnce(
          action.targetSourceId,
          session.includeAccessibility || Boolean(preElements?.length)
        );
      } catch (err) {
        log.warn('[ComputerUse] Post-action verification capture failed', err);
      }
      try {
        foregroundTitle = await this.adapters.inspectForegroundWindowTitle();
      } catch {
        foregroundTitle = null;
      }
    }

    const semantic = evaluateActionSemanticVerification({
      action,
      preElements,
      postElements: postActionCapture?.accessibilityElements,
      foregroundWindowTitle: foregroundTitle,
      postCapturePresent: Boolean(postActionCapture),
    });

    return {
      actionId: action.id,
      ok: execResult.ok,
      verified: execResult.ok && semantic.verified,
      message: execResult.ok ? semantic.reason : execResult.message,
      postActionCapture,
      verification: execResult.ok ? semantic : undefined,
    };
  }

  dispose(): void {
    this.sessionManager.dispose();
    this.clearCapture();
  }
}
