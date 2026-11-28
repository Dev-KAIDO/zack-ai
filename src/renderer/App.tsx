/**
 * Zack AI — Root App Component
 *
 * Layout: Custom TitleBar + Sidebar + Main Content Area (Chat, Tasks, Settings)
 */

import React, { useEffect, useState } from 'react';
import ChatView from './components/chat/ChatView';
import Sidebar, { type AppView } from './components/layout/Sidebar';
import TitleBar from './components/layout/TitleBar';
import SettingsView from './features/settings/SettingsView';
import TasksView from './features/tasks/TasksView';
import { useAgentStore } from './stores/agent-store';
import { useChatStore } from './stores/chat-store';

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>('chat');
  const initializeChat = useChatStore((state) => state.initialize);
  const initializeAgent = useAgentStore((state) => state.initialize);

  useEffect(() => {
    void initializeChat();
    void initializeAgent();
  }, [initializeChat, initializeAgent]);

  return (
    <div className="app-container">
      <TitleBar />

      <div className="app-body">
        <Sidebar currentView={currentView} onNavigate={setCurrentView} />

        <main className="main-content">
          {currentView === 'chat' && (
            <ChatView onOpenSettings={() => setCurrentView('settings')} />
          )}
          {currentView === 'tasks' && <TasksView />}
          {currentView === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
