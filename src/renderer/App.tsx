/**
 * Zack AI — Root App Component
 *
 * Includes persistent visible screen-sharing indicator banner with immediate
 * Pause/Resume and Stop controls whenever an observation session is active.
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ChatView from './components/chat/ChatView';
import Sidebar, { type AppView } from './components/layout/Sidebar';
import TitleBar from './components/layout/TitleBar';
import ComputerAssistView from './features/computer-use/ComputerAssistView';
import SettingsView from './features/settings/SettingsView';
import TasksView from './features/tasks/TasksView';
import { useAgentStore } from './stores/agent-store';
import { useChatStore } from './stores/chat-store';
import { useComputerStore } from './stores/computer-store';

function formatCountdown(expiresAt?: number, now = Date.now()): string {
  if (!expiresAt) return '';
  const remainingSec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const { t } = useTranslation();
  const [currentView, setCurrentView] = useState<AppView>('chat');
  const [now, setNow] = useState(() => Date.now());

  const initializeChat = useChatStore((state) => state.initialize);
  const initializeAgent = useAgentStore((state) => state.initialize);
  const initializeComputer = useComputerStore((state) => state.initialize);
  const session = useComputerStore((state) => state.session);
  const pauseSession = useComputerStore((state) => state.pauseSession);
  const resumeSession = useComputerStore((state) => state.resumeSession);
  const stopSession = useComputerStore((state) => state.stopSession);

  useEffect(() => {
    void initializeChat();
    void initializeAgent();
    void initializeComputer();
  }, [initializeChat, initializeAgent, initializeComputer]);

  useEffect(() => {
    if (!session.active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session.active]);

  return (
    <div className="app-container">
      <TitleBar />

      {session.active && (
        <div className={`capture-banner ${session.paused ? 'capture-banner-paused' : ''}`} role="status">
          <div className="capture-banner-info">
            <span>{session.paused ? '⏸️' : '🔴'}</span>
            <strong>
              {session.paused ? t('computer.bannerPaused') : t('computer.bannerActive')}
            </strong>
            <span>{session.sourceName}</span>
            {session.expiresAt && (
              <span className="cap-badge" dir="ltr">
                {t('computer.bannerRemaining')}: {formatCountdown(session.expiresAt, now)}
              </span>
            )}
          </div>
          <div className="capture-banner-actions">
            {session.paused ? (
              <button type="button" className="btn-secondary" onClick={() => void resumeSession()}>
                {t('computer.resumeBtn')}
              </button>
            ) : (
              <button type="button" className="btn-secondary" onClick={() => void pauseSession()}>
                {t('computer.pauseBtn')}
              </button>
            )}
            <button type="button" className="btn-danger" onClick={() => void stopSession()}>
              {t('computer.stopBtn')}
            </button>
          </div>
        </div>
      )}

      <div className="app-body">
        <Sidebar currentView={currentView} onNavigate={setCurrentView} />

        <main className="main-content">
          {currentView === 'chat' && (
            <ChatView onOpenSettings={() => setCurrentView('settings')} />
          )}
          {currentView === 'tasks' && <TasksView />}
          {currentView === 'computer' && <ComputerAssistView />}
          {currentView === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
