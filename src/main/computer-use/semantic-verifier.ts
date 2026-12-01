/**
 * Pre/Post UI Automation Semantic Verifier (AUD-006, Brief §9)
 *
 * Prevents false-positive "Verified" claims after desktop actions by inspecting
 * active foreground window focus and comparing pre-action vs post-action UIA control trees.
 * Explicitly reports structured fallback when UIA is unavailable on custom-rendered apps.
 *
 * @module main/computer-use/semantic-verifier
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  ProposedComputerAction,
  SemanticVerificationResult,
  UIElementInfo,
} from '../../shared/types';

const execFileAsync = promisify(execFile);

const FOREGROUND_WINDOW_SCRIPT = `
Add-Type -AssemblyName UIAutomationClient
$focused = [System.Windows.Automation.AutomationElement]::FocusedElement
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$curr = $focused
$top = $null
while ($null -ne $curr) {
  $parent = $null
  try { $parent = $walker.GetParent($curr) } catch {}
  if ($null -eq $parent -or $parent -eq [System.Windows.Automation.AutomationElement]::RootElement) {
    $top = $curr
    break
  }
  $curr = $parent
}
if ($null -ne $top) {
  try { $top.Current.Name } catch { '' }
}
`;

export async function inspectForegroundWindowTitle(): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', FOREGROUND_WINDOW_SCRIPT],
      { timeout: 3000, windowsHide: true }
    );
    const trimmed = stdout.trim();
    return trimmed || null;
  } catch {
    return null;
  }
}

function serializeElementSignature(el: UIElementInfo): string {
  return `${el.controlType}|${el.automationId ?? ''}|${el.name}|${el.isEnabled ? '1' : '0'}|${el.bounds.x},${el.bounds.y},${el.bounds.width},${el.bounds.height}`;
}

export function windowTitleMatchesTarget(foregroundTitle: string, targetWindowName: string): boolean {
  const fg = foregroundTitle.trim().toLowerCase();
  const target = targetWindowName.trim().toLowerCase();
  if (!fg || !target) return false;
  return fg.includes(target) || target.includes(fg);
}

/**
 * Evaluate post-action semantic outcome cleanly against foreground window focus and UIA diffs.
 */
export function evaluateActionSemanticVerification(params: {
  action: ProposedComputerAction;
  preElements?: UIElementInfo[];
  postElements?: UIElementInfo[];
  foregroundWindowTitle?: string | null;
  postCapturePresent: boolean;
}): SemanticVerificationResult {
  const { action, preElements, postElements, foregroundWindowTitle, postCapturePresent } = params;

  if (!postCapturePresent) {
    return {
      verified: false,
      confidence: 'unverified',
      reason: 'لم تُلتقط صورة تحقق بعد تنفيذ الإجراء (تعذر تأكيد النتيجة).',
      checks: {
        postCapturePresent: false,
        windowFocusMatched: null,
        uiaTreeDeltaDetected: null,
        targetElementStateChanged: null,
      },
    };
  }

  const fgKnown = typeof foregroundWindowTitle === 'string' && foregroundWindowTitle.trim().length > 0;
  const windowFocusMatched = fgKnown
    ? windowTitleMatchesTarget(foregroundWindowTitle!, action.targetWindowName)
    : null;

  if (windowFocusMatched === false) {
    return {
      verified: false,
      confidence: 'unverified',
      reason: `النافذة النشطة حالياً ("${foregroundWindowTitle}") لا تطابق الهدف ("${action.targetWindowName}").`,
      checks: {
        postCapturePresent: true,
        windowFocusMatched: false,
        uiaTreeDeltaDetected: null,
        targetElementStateChanged: null,
      },
    };
  }

  const hasPre = Array.isArray(preElements) && preElements.length > 0;
  const hasPost = Array.isArray(postElements) && postElements.length > 0;

  if (action.kind === 'focus_window') {
    return {
      verified: true,
      confidence: windowFocusMatched === true ? 'high' : 'medium',
      reason:
        windowFocusMatched === true
          ? `تم تركيز النافذة "${action.targetWindowName}" والتحقق منها عبر UIA.`
          : 'التُقطت صورة بعد التركيز دون توفر اسم النافذة من UI Automation.',
      checks: {
        postCapturePresent: true,
        windowFocusMatched,
        uiaTreeDeltaDetected: null,
        targetElementStateChanged: null,
      },
    };
  }

  if (!hasPre || !hasPost) {
    return {
      verified: false,
      confidence: 'medium',
      reason:
        'التُقطت لقطة شاشة بعد الإجراء، لكن شجرة UI Automation غير متوفرة لهذا التطبيق — يرجى التحقق بصرياً.',
      checks: {
        postCapturePresent: true,
        windowFocusMatched,
        uiaTreeDeltaDetected: null,
        targetElementStateChanged: null,
      },
    };
  }

  const preSigs = preElements!.map(serializeElementSignature);
  const postSigs = postElements!.map(serializeElementSignature);
  const uiaTreeDeltaDetected =
    preSigs.length !== postSigs.length || preSigs.some((sig, idx) => sig !== postSigs[idx]);

  let targetElementStateChanged: boolean | null = null;
  if (action.elementName) {
    const preTarget = preElements!.find(
      (el) => el.name.toLowerCase() === action.elementName!.toLowerCase()
    );
    const postTarget = postElements!.find(
      (el) => el.name.toLowerCase() === action.elementName!.toLowerCase()
    );
    if (preTarget || postTarget) {
      targetElementStateChanged =
        !preTarget ||
        !postTarget ||
        serializeElementSignature(preTarget) !== serializeElementSignature(postTarget);
    }
  }

  if (!uiaTreeDeltaDetected) {
    return {
      verified: false,
      confidence: 'unverified',
      reason:
        'لم يتغير أي عنصر أو حالة تحكم في شجرة UI Automation بعد تنفيذ الإجراء (تجنب التأكيد الزائف).',
      checks: {
        postCapturePresent: true,
        windowFocusMatched,
        uiaTreeDeltaDetected: false,
        targetElementStateChanged: targetElementStateChanged ?? false,
      },
    };
  }

  return {
    verified: true,
    confidence: 'high',
    reason: 'تم تنفيذ الإجراء وتأكيد تغيّر حالة الواجهة عبر UI Automation ولقطة ما بعد الإجراء.',
    checks: {
      postCapturePresent: true,
      windowFocusMatched,
      uiaTreeDeltaDetected: true,
      targetElementStateChanged,
    },
  };
}
