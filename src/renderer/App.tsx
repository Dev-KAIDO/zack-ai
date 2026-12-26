/**
 * Zack AI — Root App Component (Phase 1 Conversation-First Workspace)
 *
 * Simplifies top-level navigation to Conversation History, Companion Cast,
 * and 9-group Settings, while keeping Study/PDF, Agent Tasks, and Screen
 * Assistance accessible side-by-side inside contextual drawers.
 *
 * Includes persistent visible indicators & immediate stop controls whenever
 * screen sharing or microphone capture is active.
 */

import React, { useEffect, useState } from 'react';
import { BookOpen, Bot, Mic, Monitor, Pause, Radio, RefreshCw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ChatView, { type WorkspaceDrawer } from './components/chat/ChatView';
import { preloadAllCelestialTextures } from './celestial/texture-manifest';
import Sidebar, { type AppView } from './components/layout/Sidebar';
import TitleBar from './components/layout/TitleBar';
import SpaceBackdrop from './components/ui/SpaceBackdrop';
import CharactersView from './features/characters/CharactersView';
import ComputerAssistView from './features/computer-use/ComputerAssistView';
import StudyView from './features/documents/StudyView';
import SettingsView, { type SettingsTab } from './features/settings/SettingsView';
import TasksView from './features/tasks/TasksView';
import { detectMessageEmotion } from '../shared/celestial';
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

function formatBannerTime(timestamp?: number, locale = 'ar-SA'): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const { t, i18n } = useTranslation();
  const [currentView, setCurrentView] = useState<AppView>('chat');
  const [activeDrawer, setActiveDrawer] = useState<WorkspaceDrawer>('none');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('providers');
  const [now, setNow] = useState(() => Date.now());

  const initializeChat = useChatStore((state) => state.initialize);
  const initializeAgent = useAgentStore((state) => state.initialize);
  const initializeComputer = useComputerStore((state) => state.initialize);
  const initializeVoice = useVoiceStore((state) => state.initialize);
  const reducedMotion = useChatStore((state) => state.petSettings.reducedMotion);

  const session = useComputerStore((state) => state.session);
  const computerBusy = useComputerStore((state) => state.isBusy);
  const pauseSession = useComputerStore((state) => state.pauseSession);
  const resumeSession = useComputerStore((state) => state.resumeSession);
  const stopSession = useComputerStore((state) => state.stopSession);
  const captureSessionFrame = useComputerStore((state) => state.captureSessionFrame);

  const isMicRecording = useVoiceStore((state) => state.isRecording);
  const stopMicAndTranscribe = useVoiceStore((state) => state.stopRecordingAndTranscribe);
  const sendChatMessage = useChatStore((state) => state.sendMessage);
  const isChatStreaming = useChatStore((state) => state.isStreaming);
  const chatMessages = useChatStore((state) => state.messages);
  const chatError = useChatStore((state) => state.error);
  const quickPromptRef = React.useRef<{
    active: boolean;
    baselineMsgCount: number;
    sawStreaming: boolean;
  }>({ active: false, baselineMsgCount: 0, sawStreaming: false });

  useEffect(() => {
    preloadAllCelestialTextures();
    void initializeChat();
    void initializeAgent();
    void initializeComputer();
    void initializeVoice();
  }, [initializeChat, initializeAgent, initializeComputer, initializeVoice]);

  useEffect(() => {
    const unsub = window.electronAPI?.chat.onQuickPrompt?.((text) => {
      const cleanPrompt = text.trim();
      if (!cleanPrompt) return;
      const empatheticMood = detectMessageEmotion(cleanPrompt);
      const state = useChatStore.getState();
      quickPromptRef.current = {
        active: true,
        baselineMsgCount: state.messages.length,
        sawStreaming: false,
      };
      window.electronAPI?.chat.updateMood(empatheticMood);
      void sendChatMessage(cleanPrompt).then((started) => {
        if (!started && quickPromptRef.current.active) {
          quickPromptRef.current.active = false;
          const latestErr = useChatStore.getState().error;
          window.electronAPI?.chat.updateMood('sad');
          window.electronAPI?.chat.showBubble(
            (latestErr || 'أضف مفتاح API من الإعدادات أولاً').slice(0, 120)
          );
        }
      });
    });
    return () => unsub?.();
  }, [sendChatMessage]);

  useEffect(() => {
    const qp = quickPromptRef.current;
    if (!qp.active) return;
    if (isChatStreaming) {
      qp.sawStreaming = true;
      window.electronAPI?.chat.updateState('speaking');
      return;
    }
    if (chatError) {
      qp.active = false;
      window.electronAPI?.chat.updateMood('sad');
      window.electronAPI?.chat.showBubble(chatError.slice(0, 120));
      return;
    }
    // Wait until streaming finishes OR a genuinely new assistant reply arrives (never show stale old message!)
    const last = chatMessages[chatMessages.length - 1];
    const hasNewAssistant =
      chatMessages.length > qp.baselineMsgCount && last && last.role === 'assistant' && Boolean(last.content);
    if (hasNewAssistant || (qp.sawStreaming && last && last.role === 'assistant' && Boolean(last.content))) {
      qp.active = false;
      const clean = last.content
        .replace(/```[\s\S]*?```/g, ' [كود] ')
        .replace(/[#*_`>]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const snippet = clean.length > 130 ? `${clean.slice(0, 130)}…` : clean;
      const mood = detectMessageEmotion(clean);
      window.electronAPI?.chat.updateMood(mood === 'sad' || mood === 'concerned' ? mood : 'happy');
      window.electronAPI?.chat.showBubble(snippet || 'تم الرد داخل المحادثة!');
    }
  }, [isChatStreaming, chatMessages, chatError]);

  // Automatic gentle mood reactions whenever the user sends messages or hits an error inside main Chat
  const lastAutoMsgIdRef = React.useRef<string>('');
  useEffect(() => {
    const last = chatMessages[chatMessages.length - 1];
    if (!last || last.id === lastAutoMsgIdRef.current) return;
    lastAutoMsgIdRef.current = last.id;
    if (quickPromptRef.current.active) return;
    if (last.role === 'user') {
      window.electronAPI?.chat.updateMood(detectMessageEmotion(last.content));
    } else if (last.role === 'assistant' && !isChatStreaming) {
      const m = detectMessageEmotion(last.content);
      if (m === 'happy' || m === 'celebrating' || m === 'sad' || m === 'concerned') {
        window.electronAPI?.chat.updateMood(m);
      }
    }
  }, [chatMessages, isChatStreaming]);

  useEffect(() => {
    if (chatError && !quickPromptRef.current.active) {
      window.electronAPI?.chat.updateMood('concerned');
    }
  }, [chatError]);

  useEffect(() => {
    if (!session.active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session.active]);

  useEffect(() => {
    const intervalSec = session.intervalSeconds ?? 0;
    if (!session.active || session.paused || intervalSec <= 0) return;
    const timer = setInterval(() => {
      if (!useComputerStore.getState().isBusy) {
        void captureSessionFrame();
      }
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [session.active, session.paused, session.intervalSeconds, captureSessionFrame]);

  const handleGlobalStopMic = async () => {
    const langHint = i18n.language === 'en' ? 'en' : 'ar';
    const text = await stopMicAndTranscribe(langHint);
    if (text) {
      await sendChatMessage(text);
    }
  };

  const handleOpenSettings = (tab: SettingsTab = 'providers') => {
    setSettingsTab(tab);
    setCurrentView('settings');
  };

  const handleToggleDrawer = (drawer: Exclude<WorkspaceDrawer, 'none'>) => {
    setCurrentView('chat');
    setActiveDrawer((prev) => (prev === drawer ? 'none' : drawer));
  };

  const drawerMeta =
    activeDrawer === 'study'
      ? { title: t('chat.toolsStudy'), icon: <BookOpen size={15} /> }
      : activeDrawer === 'tasks'
        ? { title: t('chat.toolsTasks'), icon: <Bot size={15} /> }
        : { title: t('chat.toolsScreen'), icon: <Monitor size={15} /> };

  return (
    <div className="app-container" data-reduced-motion={reducedMotion ? 'true' : 'false'}>
      <SpaceBackdrop reducedMotion={reducedMotion} />
      <TitleBar />

      {session.active && (
        <div className={`capture-banner ${session.paused ? 'capture-banner-paused' : ''}`} role="status">
          <div className="capture-banner-info">
            <span aria-hidden="true">
              {session.paused ? <Pause size={14} /> : <Radio size={14} />}
            </span>
            <strong>
              {session.paused ? t('computer.bannerPaused') : t('computer.bannerActive')}
            </strong>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setCurrentView('chat');
                setActiveDrawer('computer');
              }}
            >
              {session.sourceName}
            </button>
            {session.expiresAt && (
              <span className="cap-badge" dir="ltr">
                {t('computer.bannerRemaining')}: {formatCountdown(session.expiresAt, now)}
              </span>
            )}
            {(session.capturesCount ?? 0) > 0 && (
              <span className="cap-badge">
                {t('computer.bannerCaptures', { count: session.capturesCount })}
              </span>
            )}
            <span className="cap-badge" dir="ltr">
              {t('computer.lastUpdateLabel')}:{' '}
              {formatBannerTime(session.lastCaptureAt, i18n.language === 'en' ? 'en-US' : 'ar-SA')}
            </span>
          </div>
          <div className="capture-banner-actions">
            {!session.paused && (
              <button
                type="button"
                className="btn-secondary"
                disabled={computerBusy}
                onClick={() => void captureSessionFrame()}
                title={t('computer.captureFrameBtn')}
              >
                <RefreshCw size={13} aria-hidden="true" />
              </button>
            )}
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
            <Mic size={14} aria-hidden="true" />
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
            <div className="workspace-split">
              <ChatView
                onOpenSettings={handleOpenSettings}
                onOpenCast={() => setCurrentView('characters')}
                activeDrawer={activeDrawer}
                onToggleDrawer={handleToggleDrawer}
              />

              {activeDrawer !== 'none' && (
                <aside className="contextual-drawer" aria-label={drawerMeta.title}>
                  <div className="contextual-drawer-header">
                    <span className="contextual-drawer-title">
                      <span aria-hidden="true">{drawerMeta.icon}</span>
                      <span>{drawerMeta.title}</span>
                    </span>
                    <button
                      type="button"
                      className="title-btn"
                      onClick={() => setActiveDrawer('none')}
                      aria-label={t('chat.drawerClose')}
                      title={t('chat.drawerClose')}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="contextual-drawer-body">
                    {activeDrawer === 'study' && <StudyView />}
                    {activeDrawer === 'tasks' && <TasksView />}
                    {activeDrawer === 'computer' && <ComputerAssistView />}
                  </div>
                </aside>
              )}
            </div>
          )}

          {currentView === 'characters' && (
            <CharactersView onBackToChat={() => setCurrentView('chat')} />
          )}
          {currentView === 'settings' && (
            <SettingsView
              initialTab={settingsTab}
              onOpenCast={() => setCurrentView('characters')}
              onBackToChat={() => setCurrentView('chat')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
