/**
 * Zack AI — Main Process Entry Point
 *
 * Coordinates windows, system tray, IPC handlers, AI provider registry,
 * Agent Orchestrator, companion preferences, global hotkeys, and lifecycle.
 *
 * @module main/index
 */

import { app, BrowserWindow, globalShortcut, ipcMain, powerMonitor, screen, Tray } from 'electron';
import log from 'electron-log';
import path from 'path';
import { IPC } from '../shared/constants/ipc-channels';
import { AgentOrchestrator, ProviderAgentPlanner } from './agent/orchestrator';
import { TaskStore } from './agent/task-store';
import { ComputerInteractionService } from './computer-use/service';
import { CrashAndDiagnosticsService } from './diagnostics/crash-reporter';
import { setupAgentIPC } from './ipc/agent-handlers';
import { setupAIHandlers } from './ipc/ai-handlers';
import { setupChatBridgeIPC } from './ipc/chat-handlers';
import { setupComputerUseIPC } from './ipc/computer-handlers';
import { setupDiagnosticsIPC } from './ipc/diagnostics-handlers';
import { setupDocsIPC } from './ipc/docs-handlers';
import { setupMemorySkillsKnowledgeIPC } from './ipc/memory-skills-handlers';
import { setupPetIPC } from './ipc/pet-handlers';
import { setupSyncIPC } from './ipc/sync-handlers';
import { validateSender } from './ipc/validator';
import { setupVoiceIPC } from './ipc/voice-handlers';
import { setupWindowIPC } from './ipc/window-handlers';
import { KnowledgeIndexService } from './knowledge/service';
import { MemoryService } from './memory/service';
import { AnthropicAdapter } from './providers/adapters/anthropic-adapter';
import { GeminiAdapter } from './providers/adapters/gemini-adapter';
import { OllamaAdapter } from './providers/adapters/ollama-adapter';
import { OpenAIAdapter } from './providers/adapters/openai-adapter';
import { ProviderRegistry } from './providers/registry';
import { ModelRouter } from './providers/router';
import { SecureStorage } from './providers/secure-storage';
import { PermissionPolicyService } from './security/permission-policy';
import { SkillsService } from './skills/service';
import { PreferencesStore } from './storage/preferences-store';
import { CloudSyncService } from './sync/sync-engine';
import { createDefaultToolRegistry } from './tools/registry';
import { RollbackJournal } from './tools/rollback-journal';
import { createTray } from './tray/tray';
import { AppUpdaterService } from './updater/auto-updater';
import { VoiceService } from './voice/service';
import { createMainWindow, setQuitting } from './windows/main-window';
import { createPetWindow, reclampPetWindowToDisplay } from './windows/pet-window';

log.transports.file.level = 'info';
log.transports.console.level = 'debug';

const processStartedAt = Date.now();
const diagnosticsService = new CrashAndDiagnosticsService({
  crashDir: path.join(app.getPath('userData'), 'crash-reports'),
  startedAt: processStartedAt,
});

process.on('uncaughtException', (err) => {
  log.error('[Main] Uncaught exception:', err);
  diagnosticsService.recordError('uncaughtException', err);
});

process.on('unhandledRejection', (reason) => {
  log.error('[Main] Unhandled rejection:', reason);
  diagnosticsService.recordError('unhandledRejection', reason);
});

app.on('render-process-gone', (_event, _webContents, details) => {
  log.error('[Main] Renderer process gone:', details.reason);
  diagnosticsService.recordError(
    'rendererGone',
    new Error(`Renderer exited: ${details.reason} (code=${details.exitCode})`)
  );
});

app.on('child-process-gone', (_event, details) => {
  if (details.reason !== 'clean-exit') {
    log.warn('[Main] Child process exited abnormally:', details.type, details.reason);
    diagnosticsService.recordError(
      'childGone',
      new Error(`Child ${details.type} exited: ${details.reason} (code=${details.exitCode})`)
    );
  }
});

let mainWindow: BrowserWindow | null = null;
let petWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

// Ensure single instance on Windows
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    log.info(`Zack AI v${app.getVersion()} starting...`);

    const preferences = new PreferencesStore();
    const initialPetSettings = preferences.getPetSettings();

    mainWindow = createMainWindow();
    petWindow = createPetWindow(initialPetSettings);
    tray = createTray(mainWindow, petWindow, preferences);

    setupWindowIPC(mainWindow);
    setupPetIPC(petWindow, mainWindow, preferences);
    setupChatBridgeIPC(petWindow, preferences);

    // Initialize AI providers & capability router (keys remain strictly in Main Process)
    const permissions = new PermissionPolicyService();
    const secretStorage = new SecureStorage();
    const providerRegistry = new ProviderRegistry();
    const ollamaAdapter = new OllamaAdapter();
    providerRegistry.register(new GeminiAdapter(secretStorage));
    providerRegistry.register(new OpenAIAdapter(secretStorage));
    providerRegistry.register(new AnthropicAdapter(secretStorage));
    providerRegistry.register(ollamaAdapter);
    const modelRouter = new ModelRouter({ registry: providerRegistry, permissions });
    setupAIHandlers(providerRegistry, { router: modelRouter, ollama: ollamaAdapter });

    // Initialize Agent Runtime, Safe Tools, Permissions, Memory, Skills & Knowledge Base
    const rollback = new RollbackJournal();
    const taskStore = new TaskStore();
    taskStore.recoverInterruptedTasks();
    const toolRegistry = createDefaultToolRegistry();
    const memoryService = new MemoryService({ permissions });
    const skillsService = new SkillsService({
      allowedToolNames: toolRegistry.getAll().map((t) => t.name),
      permissions,
    });
    const knowledgeService = new KnowledgeIndexService({ permissions });

    const orchestrator = new AgentOrchestrator({
      taskStore,
      tools: toolRegistry,
      permissions,
      rollback,
      planner: new ProviderAgentPlanner(providerRegistry, modelRouter),
      skills: skillsService,
      memory: memoryService,
      knowledge: knowledgeService,
      onTaskUpdated: (task) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC.AGENT_TASK_UPDATED, task);
        }
        const petCfg = preferences.getPetSettings();
        if (petWindow && !petWindow.isDestroyed() && petCfg.visible && petCfg.mode !== 'hidden') {
          if (task.status === 'planning' || task.status === 'running') {
            petWindow.webContents.send(IPC.STATE_CHANGED, 'thinking');
          } else if (task.status === 'awaiting_approval') {
            petWindow.webContents.send(IPC.STATE_CHANGED, 'curious');
          } else if (task.status === 'completed') {
            petWindow.webContents.send(IPC.MOOD_CHANGED, 'happy');
          } else if (task.status === 'failed') {
            petWindow.webContents.send(IPC.MOOD_CHANGED, 'sad');
          }
        }
      },
    });
    setupAgentIPC({
      mainWindow,
      orchestrator,
      taskStore,
      permissions,
      rollback,
    });

    // Initialize Permission-Based Computer Assistance Service
    const computerService = new ComputerInteractionService({
      permissions,
      providers: providerRegistry,
      router: modelRouter,
      onSessionChanged: (session) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC.COMPUTER_SESSION_CHANGED, session);
        }
        const petCfg = preferences.getPetSettings();
        if (petWindow && !petWindow.isDestroyed() && petCfg.visible && petCfg.mode !== 'hidden') {
          petWindow.webContents.send(
            IPC.STATE_CHANGED,
            session.active && !session.paused ? 'listening' : 'idle'
          );
        }
      },
    });
    setupComputerUseIPC(computerService);

    // Initialize Voice & Audio Service (STT/TTS + Lip Sync)
    const voiceService = new VoiceService({
      providerRegistry,
      preferences,
      permissions,
      secretStorage,
    });
    setupVoiceIPC({
      mainWindow,
      petWindow,
      voiceService,
      preferences,
    });
    setupDocsIPC(mainWindow, permissions);
    const syncService = new CloudSyncService({
      secrets: secretStorage,
      permissions,
    });
    setupMemorySkillsKnowledgeIPC({
      mainWindow,
      memory: memoryService,
      skills: skillsService,
      knowledge: knowledgeService,
      sync: syncService,
    });
    setupSyncIPC({
      mainWindow,
      sync: syncService,
      memory: memoryService,
      preferences,
      router: modelRouter,
      permissions,
    });
    const updaterService = new AppUpdaterService();
    setupDiagnosticsIPC({
      diagnostics: diagnosticsService,
      updater: updaterService,
    });

    ipcMain.handle(IPC.APP_GET_VERSION, (event) => {
      if (!validateSender(event)) return '';
      return app.getVersion();
    });
    ipcMain.handle(IPC.APP_GET_NAME, (event) => {
      if (!validateSender(event)) return '';
      return app.getName();
    });

    const handleDisplayChange = () => {
      reclampPetWindowToDisplay(petWindow, preferences.getPetSettings());
    };
    screen.on('display-metrics-changed', handleDisplayChange);
    screen.on('display-added', handleDisplayChange);
    screen.on('display-removed', handleDisplayChange);

    powerMonitor.on('suspend', () => {
      computerService.stopSession();
      if (petWindow && !petWindow.isDestroyed()) {
        petWindow.webContents.send(IPC.STATE_CHANGED, 'sleeping');
      }
    });

    powerMonitor.on('resume', () => {
      reclampPetWindowToDisplay(petWindow, preferences.getPetSettings());
      if (petWindow && !petWindow.isDestroyed()) {
        petWindow.webContents.send(IPC.STATE_CHANGED, 'idle');
      }
    });

    mainWindow.on('closed', () => {
      screen.removeListener('display-metrics-changed', handleDisplayChange);
      screen.removeListener('display-added', handleDisplayChange);
      screen.removeListener('display-removed', handleDisplayChange);
      computerService.stopSession();
      computerService.dispose();
      mainWindow = null;
    });
    petWindow.on('closed', () => {
      petWindow = null;
    });

    // Global hotkey: Ctrl+Space to summon/hide Zack
    globalShortcut.register('CommandOrControl+Space', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    });

    diagnosticsService.markAppReady();
    log.info('Zack AI fully initialized');
  });

  app.on('window-all-closed', () => {
    // Keep app running in system tray
  });

  app.on('before-quit', () => {
    setQuitting(true);
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.close();
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
}
