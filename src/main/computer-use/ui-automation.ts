/**
 * Windows UI Automation Inspector — Optional read-only accessibility tree adapter.
 *
 * Strictly masks `IsPassword` and sensitive auth controls so credentials are
 * never stored in memory, logs, or sent to AI providers (Master Plan §5.4).
 *
 * @module main/computer-use/ui-automation
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import type { UIElementInfo } from '../../shared/types';

const execFileAsync = promisify(execFile);

const SENSITIVE_NAME_PATTERN = /(password|passcode|pin\b|secret|token|كلمة\s*المرور|كلمة\s*السر|الرمز\s*السري)/i;

// Fixed read-only PowerShell UIA query — receives target title via env var, never string interpolation
const READ_UIA_SCRIPT = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$targetTitle = $env:ZACK_UIA_WINDOW_TITLE
$root = [System.Windows.Automation.AutomationElement]::RootElement
$targetWin = $null
if (-not [string]::IsNullOrWhiteSpace($targetTitle)) {
  $children = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($w in $children) {
    try {
      $wName = [string]$w.Current.Name
      if ($wName -and $wName -notmatch '^(Zack\\s*AI|Zack\\s*Pet)$' -and $wName.IndexOf($targetTitle, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $targetWin = $w
        break
      }
    } catch {}
  }
}
$results = @()
if ($null -ne $targetWin) {
  $all = $targetWin.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $count = 0
  foreach ($el in $all) {
    if ($count -ge 45) { break }
    try {
      $c = $el.Current
      $r = $c.BoundingRectangle
      if ($r.Width -le 0 -or $r.Height -le 0 -or [double]::IsInfinity($r.X) -or [double]::IsInfinity($r.Y)) { continue }
      $typeName = $c.ControlType.ProgrammaticName -replace '^ControlType\\.', ''
      $isLabeledPane = ($typeName -eq 'Pane') -and ($c.IsPassword -or -not [string]::IsNullOrWhiteSpace([string]$c.Name))
      if ($typeName -notin @('Button','Edit','CheckBox','RadioButton','ComboBox','TabItem','Hyperlink','MenuItem','Text','ListItem','SplitButton','Custom','Document') -and -not $isLabeledPane) { continue }
      $results += [PSCustomObject]@{
        name = if ($c.IsPassword) { '' } else { [string]$c.Name }
        controlType = $typeName
        automationId = [string]$c.AutomationId
        isEnabled = [bool]$c.IsEnabled
        isPassword = [bool]$c.IsPassword
        x = [int][Math]::Round($r.X)
        y = [int][Math]::Round($r.Y)
        width = [int][Math]::Round($r.Width)
        height = [int][Math]::Round($r.Height)
      }
      $count++
    } catch {}
  }
}
$results | ConvertTo-Json -Compress
`;

export interface UIAInspectionResult {
  elements: UIElementInfo[];
  redactedPasswordFieldsCount: number;
}

/**
 * Sanitize raw extracted UIA elements, masking any password/sensitive controls.
 */
export function sanitizeUIElements(
  rawList: Array<{
    name?: string;
    controlType?: string;
    automationId?: string;
    isEnabled?: boolean;
    isPassword?: boolean;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  }>
): UIAInspectionResult {
  let redactedPasswordFieldsCount = 0;
  const elements: UIElementInfo[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const rawName = typeof item.name === 'string' ? item.name.trim() : '';
    const rawAutomationId = typeof item.automationId === 'string' ? item.automationId.trim() : '';
    const isPassword =
      Boolean(item.isPassword) ||
      SENSITIVE_NAME_PATTERN.test(rawName) ||
      SENSITIVE_NAME_PATTERN.test(rawAutomationId);

    if (isPassword) {
      redactedPasswordFieldsCount++;
    }

    elements.push({
      id: `uia-${i}`,
      name: isPassword ? '[REDACTED_PASSWORD_FIELD]' : rawName || '(unlabeled)',
      controlType: typeof item.controlType === 'string' ? item.controlType : 'Control',
      automationId: isPassword ? undefined : rawAutomationId || undefined,
      isEnabled: Boolean(item.isEnabled ?? true),
      isPassword,
      bounds: {
        x: Math.round(item.x ?? 0),
        y: Math.round(item.y ?? 0),
        width: Math.max(0, Math.round(item.width ?? 0)),
        height: Math.max(0, Math.round(item.height ?? 0)),
      },
    });
  }

  return { elements, redactedPasswordFieldsCount };
}

/**
 * Inspect visible UI Automation controls for a target window on Windows.
 */
export async function inspectWindowAccessibility(windowTitleHint?: string): Promise<UIAInspectionResult> {
  if (process.platform !== 'win32') {
    return { elements: [], redactedPasswordFieldsCount: 0 };
  }

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', READ_UIA_SCRIPT],
      {
        timeout: 2500,
        windowsHide: true,
        env: {
          ...process.env,
          ZACK_UIA_WINDOW_TITLE: windowTitleHint ?? '',
        },
      }
    );

    const trimmed = stdout.trim();
    if (!trimmed) {
      return { elements: [], redactedPasswordFieldsCount: 0 };
    }

    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return sanitizeUIElements(arr);
  } catch {
    return { elements: [], redactedPasswordFieldsCount: 0 };
  }
}
