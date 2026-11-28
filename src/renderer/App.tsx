/**
 * Zack AI — Root App Component
 *
 * Includes persistent visible indicators & immediate stop controls whenever
 * screen sharing or microphone capture is active.
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ChatView from './components/chat/ChatView';
import Sidebar, { type AppView } from './components/layout/Sidebar';
import TitleBar from './components/layout/TitleBar';
import CharactersView from './features/characters/CharactersView';
import ComputerAssistView from './features/computer-use/ComputerAssistView';
import StudyView from './features/documents/StudyView';
import MemoryView from './features/memory/MemoryView';
import SettingsView from './features/settings/SettingsView';
import SkillsView from './features/skills/SkillsView';
import TasksView from './features/tasks/TasksView';
import { useAgentStore } from './stores/agent-store';
import { useChatStore } from './stores/chat-store';
import { useComputerStore } from './stores/computer-store';
import { useVoiceStore } from './stores/voice-store';

function formatCountdown(expiresAt?: number, now = Date.now()): string {
  if (!expiresAt) return '';
  const remainingSec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const { t, i18n } = useTranslation();
  const [currentView, setCurrentView] = useState<AppView>('chat');
  const [now, setNow] = useState(() => Date.now());

  const initializeChat = useChatStore((state) => state.initialize);
  const initializeAgent = useAgentStore((state) => state.initialize);
  const initializeComputer = useComputerStore((state) => state.initialize);
  const initializeVoice = useVoiceStore((state) => state.initialize);

  const session = useComputerStore((state) => state.session);
  const pauseSession = useComputerStore((state) => state.pauseSession);
  const resumeSession = useComputerStore((state) => state.resumeSession);
  const stopSession = useComputerStore((state) => state.stopSession);

  const isMicRecording = useVoiceStore((state) => state.isRecording);
  const stopMicAndTranscribe = useVoiceStore((state) => state.stopRecordingAndTranscribe);
  const sendChatMessage = useChatStore((state) => state.sendMessage);

  useEffect(() => {
    void initializeChat();
    void initializeAgent();
    void initializeComputer();
    void initializeVoice();
  }, [initializeChat, initializeAgent, initializeComputer, initializeVoice]);

  useEffect(() => {
    if (!session.active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session.active]);

  const handleGlobalStopMic = async () => {
    const langHint = i18n.language === 'en' ? 'en' : 'ar';
    const text = await stopMicAndTranscribe(langHint);
    if (text) {
      await sendChatMessage(text);
    }
  };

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

      {isMicRecording && (
        <div className="capture-banner" role="status">
          <div className="capture-banner-info">
            <strong>{t('voice.micBanner')}</strong>
          </div>
          <div className="capture-banner-actions">
            <button
              type="button"
              className="btn-danger"
              onClick={() => void handleGlobalStopMic()}
            >
              {t('voice.stopMicBtn')}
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
          {currentView === 'study' && <StudyView />}
          {currentView === 'characters' && <CharactersView />}
          {currentView === 'memory' && <MemoryView />}
          {currentView === 'skills' && <SkillsView />}
          {currentView === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
