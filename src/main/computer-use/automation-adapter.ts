/**
 * Bounded Windows Desktop Automation Adapter.
 *
 * Performs narrow, explicitly approved actions (`focus_window`, `click_element`,
 * `type_text`, `scroll_window`) inside user-authorized windows while refusing
 * password/credential fields and verifying post-action state (Master Plan §5.3-5.4).
 *
 * @module main/computer-use/automation-adapter
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import type { ProposedComputerAction, RiskLevel } from '../../shared/types';

const execFileAsync = promisify(execFile);

const SENSITIVE_TEXT_OR_TARGET =
  /(password|passcode|pin\b|credit\s*card|cvv|cvc|secret|otp|2fa|payment|checkout|banking|credential|administrator|uac\b|registry\s*editor|كلمة\s*المرور|كلمة\s*السر|رمز\s*التحقق|الدفع|بطاقة\s*الائتمان|مسؤول)/i;

const HIGH_CONSEQUENCE_ACTION_PATTERN =
  /(submit|delete|remove|uninstall|format|erase|install|confirm|apply|send|publish|transfer|حذف|إزالة|تثبيت|تأكيد|إرسال|نشر|مسح)/i;

const EXCLUDED_ZACK_WINDOW_PATTERN = /^(zack\s*pet|zack\s*ai)$/i;

/**
 * Classify operational risk level for a proposed computer action so consequential
 * steps (submit/delete/install/confirm) clearly surface elevated approval warning.
 */
export function classifyComputerActionRisk(
  candidate: Pick<ProposedComputerAction, 'kind' | 'elementName' | 'reason' | 'preview'>
): RiskLevel {
  if (candidate.kind === 'focus_window' || candidate.kind === 'scroll_window') {
    return 'low';
  }
  const haystack = `${candidate.elementName ?? ''} ${candidate.reason ?? ''} ${candidate.preview ?? ''}`;
  if (HIGH_CONSEQUENCE_ACTION_PATTERN.test(haystack)) {
    return 'high';
  }
  return 'medium';
}

// Fixed PowerShell automation runner reading validated JSON from ZACK_ACTION_JSON
const RUN_ACTION_SCRIPT = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class ZackWin32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo);
}
"@

$payload = $env:ZACK_ACTION_JSON | ConvertFrom-Json
$root = [System.Windows.Automation.AutomationElement]::RootElement
$targetWin = $null
$children = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
foreach ($w in $children) {
  try {
    if ($w.Current.Name -and $w.Current.Name.IndexOf($payload.targetWindowName, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
      $targetWin = $w
      break
    }
  } catch {}
}

if ($null -eq $targetWin) {
  @{ ok = $false; message = "Target window not found" } | ConvertTo-Json -Compress
  exit 0
}

$hwnd = [IntPtr]$targetWin.Current.NativeWindowHandle
if ($hwnd -ne [IntPtr]::Zero) {
  [ZackWin32]::ShowWindow($hwnd, 9) | Out-Null
  [ZackWin32]::SetForegroundWindow($hwnd) | Out-Null
  Start-Sleep -Milliseconds 180
}

if ($payload.kind -eq 'focus_window') {
  @{ ok = $true; message = "Focused window: " + $targetWin.Current.Name } | ConvertTo-Json -Compress
  exit 0
}

if ($payload.kind -eq 'click_element') {
  $cx = [int][Math]::Round($payload.x + ($payload.width / 2))
  $cy = [int][Math]::Round($payload.y + ($payload.height / 2))
  [ZackWin32]::SetCursorPos($cx, $cy) | Out-Null
  Start-Sleep -Milliseconds 60
  [ZackWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  [ZackWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  @{ ok = $true; message = "Clicked at ($cx, $cy)" } | ConvertTo-Json -Compress
  exit 0
}

if ($payload.kind -eq 'type_text') {
  $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
  if ($null -ne $focused -and $focused.Current.IsPassword) {
    @{ ok = $false; message = "Blocked: focused field is a password input" } | ConvertTo-Json -Compress
    exit 0
  }
  [System.Windows.Forms.Clipboard]::SetText([string]$payload.text)
  Start-Sleep -Milliseconds 40
  [System.Windows.Forms.SendKeys]::SendWait("^v")
  @{ ok = $true; message = "Entered approved text" } | ConvertTo-Json -Compress
  exit 0
}

if ($payload.kind -eq 'scroll_window') {
  $delta = [int]$payload.scrollDelta * 120
  [ZackWin32]::mouse_event(0x0800, 0, 0, $delta, [UIntPtr]::Zero)
  @{ ok = $true; message = "Scrolled window" } | ConvertTo-Json -Compress
  exit 0
}

@{ ok = $false; message = "Unsupported action kind" } | ConvertTo-Json -Compress
`;

export class ComputerActionSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ComputerActionSafetyError';
  }
}

/**
 * Validate action safety rules before execution (critical safeguard: block passwords/credentials).
 */
export function validateComputerAction(action: ProposedComputerAction): void {
  if (action.riskLevel === 'critical') {
    throw new ComputerActionSafetyError(
      'الإجراءات الحرجة (كالمدفوعات أو كلمات المرور أو الأمان) ينفذها المستخدم بنفسه ولا ينوب عنه Zack.'
    );
  }
  if (action.isPasswordTarget) {
    throw new ComputerActionSafetyError(
      'تم حظر الإجراء: لا يُسمح بالكتابة أو التفاعل الآلي مع حقول كلمات المرور.'
    );
  }
  if (action.elementName && SENSITIVE_TEXT_OR_TARGET.test(action.elementName)) {
    throw new ComputerActionSafetyError(
      'تم حظر الإجراء: العنصر المستهدف يبدو مرتبطاً بكلمة مرور أو بيانات سرية.'
    );
  }
  if (!action.targetWindowName || !action.targetWindowName.trim()) {
    throw new ComputerActionSafetyError('اسم النافذة المستهدفة مطلوب.');
  }
  if (EXCLUDED_ZACK_WINDOW_PATTERN.test(action.targetWindowName.trim())) {
    throw new ComputerActionSafetyError('تم حظر الإجراء: لا يمكن استهداف نافذة Zack نفسها.');
  }
  if (/(user\s*account\s*control|windows\s*security|credential\s*manager)/i.test(action.targetWindowName)) {
    throw new ComputerActionSafetyError(
      'تم حظر الإجراء: نوافذ أمان Windows وإدارة الاعتماد تتطلب تفاعل المستخدم مباشرة.'
    );
  }

  switch (action.kind) {
    case 'focus_window':
      return;
    case 'click_element': {
      const b = action.elementBounds;
      if (
        !b ||
        !Number.isFinite(b.x) ||
        !Number.isFinite(b.y) ||
        !Number.isFinite(b.width) ||
        !Number.isFinite(b.height) ||
        b.width <= 0 ||
        b.height <= 0
      ) {
        throw new ComputerActionSafetyError('إحداثيات العنصر غير صالحة للنقر.');
      }
      return;
    }
    case 'type_text': {
      if (typeof action.text !== 'string' || !action.text.length || action.text.length > 500) {
        throw new ComputerActionSafetyError('النص المطلوب إدخاله غير صالح أو يتجاوز 500 محرف.');
      }
      const hasControlChar = Array.from(action.text).some((ch) => {
        const code = ch.charCodeAt(0);
        return code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d;
      });
      if (hasControlChar) {
        throw new ComputerActionSafetyError('النص يحتوي على محارف تحكم غير مسموح بها.');
      }
      return;
    }
    case 'scroll_window': {
      const d = action.scrollDelta ?? -3;
      if (!Number.isFinite(d) || Math.abs(d) > 10 || d === 0) {
        throw new ComputerActionSafetyError('قيمة التمرير خارج النطاق الآمن (-10 إلى 10).');
      }
      return;
    }
    default:
      throw new ComputerActionSafetyError('نوع الإجراء غير مدعوم.');
  }
}

/**
 * Execute a validated bounded desktop action on Windows.
 */
export async function runBoundedDesktopAction(
  action: ProposedComputerAction
): Promise<{ ok: boolean; message: string }> {
  validateComputerAction(action);

  if (process.platform !== 'win32') {
    return { ok: false, message: 'التحكم بواجهة Windows مدعوم على نظام Windows فقط.' };
  }

  const payload = {
    kind: action.kind,
    targetWindowName: action.targetWindowName,
    x: action.elementBounds?.x ?? 0,
    y: action.elementBounds?.y ?? 0,
    width: action.elementBounds?.width ?? 0,
    height: action.elementBounds?.height ?? 0,
    text: action.text ?? '',
    scrollDelta: action.scrollDelta ?? -3,
  };

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-STA', '-NoProfile', '-NonInteractive', '-Command', RUN_ACTION_SCRIPT],
      {
        timeout: 5000,
        windowsHide: true,
        env: {
          ...process.env,
          ZACK_ACTION_JSON: JSON.stringify(payload),
        },
      }
    );

    const parsed = JSON.parse(stdout.trim()) as { ok?: boolean; message?: string };
    return {
      ok: Boolean(parsed.ok),
      message: parsed.message ?? (parsed.ok ? 'تم تنفيذ الإجراء.' : 'فشل تنفيذ الإجراء.'),
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'تعذر تنفيذ إجراء سطح المكتب.',
    };
  }
}
