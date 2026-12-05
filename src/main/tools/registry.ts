/**
 * Tool Registry — Central allowlist of safe tools exposed to the Agent Orchestrator.
 *
 * @module main/tools/registry
 */

import {
  createFileTool,
  deleteFileTool,
  listDirectoryTool,
  moveFileTool,
  readFileTool,
  searchFilesTool,
  writeFileTool,
} from './file-tools';
import { getSystemInfoTool, launchAppTool } from './system-tools';
import { workspaceCommandTool } from './workspace-command-tool';
import { webFetchPageTool, webSearchTool } from './web-research-tool';
import type { AgentTool } from './types';

export class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void {
    this.tools.set(tool.name, tool);
  }

  get(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  getAll(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Render compact tool catalog instructions for the Agent Planner prompt.
   */
  describeForPlanner(): string {
    return this.getAll()
      .map(
        (t) =>
          `- ${t.name} (risk: ${t.riskLevel}): ${t.description}\n  args: ${t.parametersDescription}`
      )
      .join('\n');
  }
}

export function createDefaultToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  registry.register(listDirectoryTool);
  registry.register(readFileTool);
  registry.register(searchFilesTool);
  registry.register(createFileTool);
  registry.register(writeFileTool);
  registry.register(moveFileTool);
  registry.register(deleteFileTool);
  registry.register(getSystemInfoTool);
  registry.register(launchAppTool);
  registry.register(workspaceCommandTool);
  registry.register(webSearchTool);
  registry.register(webFetchPageTool);
  return registry;
}
