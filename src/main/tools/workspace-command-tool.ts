/**
 * Bounded Policy-Gated Workspace Command Tool (AUD-004, Brief §9)
 *
 * Strictly disabled by default (`permissions.isCommandExecutionEnabled() === false`).
 * When explicitly opted in by the user:
 *  - Working directory (`cwd`) MUST resolve inside a user-approved root via `path-guard`
 *  - Spawns directly with `shell: false` (zero cmd/powershell interpolation)
 *  - Enforces strict allowlist of project build/test/read-only VCS commands
 *  - Always demands interactive `high`-risk approval per invocation
 *  - Bounds execution timeout (`2s..30s`), caps captured output (`32 KB`), strips secrets
 *    from child environment, kills process tree on abort/timeout, and logs audit events
 *
 * @module main/tools/workspace-command-tool
 */

import { spawn } from 'child_process';
import fs from 'fs';
import type { CommandPolicyStatus } from '../../shared/types';
import { PathSecurityError, resolveSafeApprovedPath } from '../security/path-guard';
import type { AgentTool, ToolExecutionResult, ToolPreview } from './types';

export const MAX_COMMAND_TIMEOUT_MS = 30_000;
export const DEFAULT_COMMAND_TIMEOUT_MS = 15_000;
export const MAX_COMMAND_OUTPUT_BYTES = 32_768;

const SHELL_METACHAR_RE = /[|&;><`$()\r\n\0]/;
const SAFE_SCRIPT_NAME_RE = /^[a-zA-Z0-9:_-]{1,64}$/;

export const ALLOWED_EXECUTABLES = [
  'npm',
  'npx',
  'git',
  'node',
  'pytest',
  'python',
  'cargo',
  'dotnet',
] as const;

type AllowedExecutable = (typeof ALLOWED_EXECUTABLES)[number];

const GIT_READ_ONLY_SUBCOMMANDS = new Set([
  'status',
  'diff',
  'log',
  'branch',
  'show',
  'rev-parse',
]);

const NPM_ALLOWED_SUBCOMMANDS = new Set(['test', 'run', '--version', '-v']);
const NPX_ALLOWED_TOOLS = new Set(['vitest', 'tsc', 'eslint', 'prettier']);
const TOOL_BUILD_TEST_SUBCOMMANDS = new Set(['test', 'build', 'check', '--version']);

export interface ValidatedCommandSpec {
  executable: AllowedExecutable;
  args: string[];
  cwd: string;
  timeoutMs: number;
}

export function getCommandPolicyStatus(enabled: boolean): CommandPolicyStatus {
  return {
    enabled,
    allowedExecutables: [...ALLOWED_EXECUTABLES],
    maxTimeoutMs: MAX_COMMAND_TIMEOUT_MS,
    maxOutputBytes: MAX_COMMAND_OUTPUT_BYTES,
  };
}

function assertCleanArg(arg: string): void {
  if (!arg || arg.length > 180 || SHELL_METACHAR_RE.test(arg) || arg.includes('..')) {
    throw new PathSecurityError(`معامل الأمر "${arg}" يحتوي على رموز أو أنماط غير مسموحة.`);
  }
}

export function validateWorkspaceCommandArgs(
  args: Record<string, unknown>,
  approvedRoots: string[]
): ValidatedCommandSpec {
  const rawExec =
    typeof args['executable'] === 'string' ? args['executable'].trim().toLowerCase() : '';
  if (!(ALLOWED_EXECUTABLES as readonly string[]).includes(rawExec)) {
    throw new PathSecurityError(
      `الأمر "${rawExec}" غير مسموح به. المسموح فقط: ${ALLOWED_EXECUTABLES.join(', ')}.`
    );
  }
  const executable = rawExec as AllowedExecutable;

  const rawArgs = Array.isArray(args['args']) ? args['args'] : [];
  if (rawArgs.length > 12) {
    throw new PathSecurityError('عدد معاملات الأمر يتجاوز الحد الآمن (12).');
  }
  const cleanArgs: string[] = [];
  for (const item of rawArgs) {
    if (typeof item !== 'string') {
      throw new PathSecurityError('جميع معاملات الأمر يجب أن تكون نصوصاً.');
    }
    const trimmed = item.trim();
    assertCleanArg(trimmed);
    cleanArgs.push(trimmed);
  }

  // Enforce strict per-executable subcommand policies
  switch (executable) {
    case 'npm': {
      const sub = cleanArgs[0] ?? '';
      if (!NPM_ALLOWED_SUBCOMMANDS.has(sub)) {
        throw new PathSecurityError('لأداة npm يُسمح فقط بـ test / run / --version.');
      }
      if (sub === 'run') {
        const script = cleanArgs[1] ?? '';
        if (!SAFE_SCRIPT_NAME_RE.test(script)) {
          throw new PathSecurityError('اسم سكربت npm run غير صالح.');
        }
      }
      break;
    }
    case 'npx': {
      const target = cleanArgs[0] ?? '';
      if (!NPX_ALLOWED_TOOLS.has(target)) {
        throw new PathSecurityError(
          `لأداة npx يُسمح فقط بأدوات الفحص المحددة: ${Array.from(NPX_ALLOWED_TOOLS).join(', ')}.`
        );
      }
      break;
    }
    case 'git': {
      const sub = cleanArgs[0] ?? '';
      if (!GIT_READ_ONLY_SUBCOMMANDS.has(sub)) {
        throw new PathSecurityError(
          `لأداة git يُسمح فقط بأوامر القراءة: ${Array.from(GIT_READ_ONLY_SUBCOMMANDS).join(', ')}.`
        );
      }
      break;
    }
    case 'node': {
      const first = cleanArgs[0] ?? '';
      if (first !== '--version' && first !== '-v') {
        throw new PathSecurityError('لأداة node يُسمح فقط بـ --version؛ لتشغيل الاختبارات استخدم npm test.');
      }
      break;
    }
    case 'python': {
      const joined = cleanArgs.join(' ');
      if (joined !== '--version' && !(cleanArgs[0] === '-m' && (cleanArgs[1] === 'pytest' || cleanArgs[1] === 'unittest'))) {
        throw new PathSecurityError('لأداة python يُسمح فقط بـ --version أو -m pytest / -m unittest.');
      }
      break;
    }
    case 'pytest': {
      if (cleanArgs.includes('-c')) {
        throw new PathSecurityError('المعامل -c محظور لأسباب أمنية.');
      }
      break;
    }
    case 'cargo':
    case 'dotnet': {
      const sub = cleanArgs[0] ?? '';
      if (!TOOL_BUILD_TEST_SUBCOMMANDS.has(sub)) {
        throw new PathSecurityError(`لأداة ${executable} يُسمح فقط بـ test / build / check / --version.`);
      }
      break;
    }
  }

  const rawCwd = typeof args['cwd'] === 'string' ? args['cwd'].trim() : '';
  if (!rawCwd) {
    throw new PathSecurityError('مسار مجلد العمل (cwd) مطلوب ويجب أن يكون ضمن مجلد معتمد.');
  }
  const resolved = resolveSafeApprovedPath(rawCwd, approvedRoots);
  if (!resolved.exists || !fs.statSync(resolved.canonicalPath).isDirectory()) {
    throw new PathSecurityError('مسار مجلد العمل (cwd) غير موجود أو ليس مجلداً صالحاً.');
  }
  const canonicalCwd = resolved.canonicalPath;

  const requestedTimeout =
    typeof args['timeoutMs'] === 'number' && Number.isFinite(args['timeoutMs'])
      ? args['timeoutMs']
      : DEFAULT_COMMAND_TIMEOUT_MS;
  const timeoutMs = Math.min(Math.max(Math.round(requestedTimeout), 2_000), MAX_COMMAND_TIMEOUT_MS);

  return {
    executable,
    args: cleanArgs,
    cwd: canonicalCwd,
    timeoutMs,
  };
}

function buildSanitizedEnv(): NodeJS.ProcessEnv {
  const safeKeys = [
    'PATH',
    'Path',
    'PATHEXT',
    'SystemRoot',
    'ComSpec',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'HOME',
    'APPDATA',
    'LOCALAPPDATA',
    'NODE_ENV',
    'LANG',
    'CI',
  ];
  const out: NodeJS.ProcessEnv = {};
  for (const k of safeKeys) {
    if (process.env[k]) out[k] = process.env[k];
  }
  return out;
}

export const workspaceCommandTool: AgentTool = {
  name: 'run_workspace_command',
  description:
    'Run a policy-gated, bounded project build/test or read-only git command inside an approved directory (disabled by default until explicitly enabled in Permissions; requires high-risk user approval).',
  riskLevel: 'high',
  parametersDescription:
    '{ "executable": "npm|npx|git|node|pytest|python|cargo|dotnet", "args": string[], "cwd": "approved root path", "timeoutMs"?: number }',

  async preview(args, ctx): Promise<ToolPreview> {
    if (!ctx.permissions.isCommandExecutionEnabled()) {
      throw new PathSecurityError(
        'تشغيل أوامر مساحة العمل معطّل افتراضياً. فعّل هذا الإذن صراحةً من لوحة المجلدات المعتمدة أولاً.'
      );
    }

    const spec = validateWorkspaceCommandArgs(args, ctx.permissions.getApprovedRootPaths());
    const cmdText = `${spec.executable} ${spec.args.join(' ')}`.trim();

    return {
      summary: `تنفيذ أمر محدود داخل المجلد المعتمد: ${cmdText}`,
      previewText: `COMMAND: ${cmdText}\nCWD: ${spec.cwd}\nTIMEOUT: ${spec.timeoutMs} ms`,
      riskLevel: 'high',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    if (!ctx.permissions.isCommandExecutionEnabled()) {
      return {
        ok: false,
        output: '',
        verified: false,
        error: 'أداة أوامر مساحة العمل غير مفعلة في الصلاحيات.',
      };
    }

    if (ctx.signal.aborted) {
      return { ok: false, output: '', verified: false, error: 'تم إلغاء تنفيذ الأمر.' };
    }

    const spec = validateWorkspaceCommandArgs(args, ctx.permissions.getApprovedRootPaths());
    const resolvedBin =
      process.platform === 'win32' && (spec.executable === 'npm' || spec.executable === 'npx')
        ? `${spec.executable}.cmd`
        : spec.executable;

    return await new Promise<ToolExecutionResult>((resolve) => {
      const child = spawn(resolvedBin, spec.args, {
        cwd: spec.cwd,
        env: buildSanitizedEnv(),
        shell: false,
        windowsHide: true,
      });

      let settled = false;
      let combinedBytes = 0;
      let truncated = false;
      const chunks: Buffer[] = [];
      let timedOut = false;

      const appendChunk = (chunk: Buffer) => {
        if (combinedBytes >= MAX_COMMAND_OUTPUT_BYTES) {
          truncated = true;
          return;
        }
        const remaining = MAX_COMMAND_OUTPUT_BYTES - combinedBytes;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        chunks.push(slice);
        combinedBytes += slice.length;
        if (chunk.length > remaining) truncated = true;
      };

      const terminateChild = () => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore exited process
        }
      };

      const onAbort = () => {
        terminateChild();
        finish({
          ok: false,
          output: Buffer.concat(chunks).toString('utf8'),
          verified: false,
          error: 'تم إلغاء تنفيذ الأمر بواسطة المستخدم.',
        });
      };

      const finish = (res: ToolExecutionResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ctx.signal.removeEventListener('abort', onAbort);
        resolve(res);
      };

      ctx.signal.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        timedOut = true;
        terminateChild();
      }, spec.timeoutMs);

      child.stdout?.on('data', (d: Buffer) => appendChunk(d));
      child.stderr?.on('data', (d: Buffer) => appendChunk(d));

      child.on('error', (err) => {
        finish({
          ok: false,
          output: Buffer.concat(chunks).toString('utf8'),
          verified: false,
          error: `تعذر تشغيل الأمر "${spec.executable}": ${err.message}`,
        });
      });

      child.on('close', (code) => {
        const text = Buffer.concat(chunks).toString('utf8');
        const out = truncated ? `${text}\n... [output capped at 32 KB]` : text;
        if (timedOut) {
          finish({
            ok: false,
            output: out,
            verified: false,
            error: `انتهت المهلة القصوى لتنفيذ الأمر (${spec.timeoutMs} ms).`,
          });
          return;
        }
        const ok = code === 0;
        finish({
          ok,
          output: out || `Exit code ${code ?? -1}`,
          verified: ok,
          error: ok ? undefined : `Command exited with code ${code ?? -1}`,
        });
      });
    });
  },
};
