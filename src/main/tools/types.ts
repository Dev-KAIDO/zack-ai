/**
 * Tool Contracts for the Agent Orchestration Layer.
 *
 * @module main/tools/types
 */

import type { RiskLevel } from '../../shared/types';
import type { PermissionPolicyService } from '../security/permission-policy';
import type { RollbackJournal } from './rollback-journal';

export interface ToolExecutionContext {
  taskId: string;
  signal: AbortSignal;
  permissions: PermissionPolicyService;
  rollback: RollbackJournal;
}

export interface ToolPreview {
  summary: string;
  previewText: string;
  riskLevel: RiskLevel;
}

export interface ToolExecutionResult {
  ok: boolean;
  output: string;
  verified: boolean;
  rollbackId?: string;
  error?: string;
}

export interface AgentTool {
  readonly name: string;
  readonly description: string;
  readonly riskLevel: RiskLevel;
  readonly parametersDescription: string;

  /** Validate args and generate a human-readable preview + effective risk level. */
  preview(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolPreview>;

  /** Execute the tool inside security boundaries and verify outcome. */
  execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult>;
}
