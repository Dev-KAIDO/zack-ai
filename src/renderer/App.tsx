/**
 * Zack AI — Root App Component
 *
 * Layout: Custom TitleBar + Sidebar + Main Content Area
 */

import React, { useEffect, useState } from 'react';
import ChatView from './components/chat/ChatView';
import Sidebar from './components/layout/Sidebar';
import TitleBar from './components/layout/TitleBar';
import SettingsView from './features/settings/SettingsView';
import { useChatStore } from './stores/chat-store';

export default function App() {
  const [currentView, setCurrentView] = useState<'chat' | 'settings'>('chat');
  const initialize = useChatStore((state) => state.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return (
    <div className="app-container">
      {/* Custom frameless title bar */}
      <TitleBar />

      <div className="app-body">
        {/* Sidebar navigation */}
        <Sidebar currentView={currentView} onNavigate={setCurrentView} />

        {/* Main content area */}
        <main className="main-content">
          {currentView === 'chat' && (
            <ChatView onOpenSettings={() => setCurrentView('settings')} />
          )}
          {currentView === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
