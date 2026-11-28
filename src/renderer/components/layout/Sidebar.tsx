/**
 * Sidebar — Navigation panel with Chat history, Tasks, Screen Assist, Study/PDF,
 * Solar Cast Gallery, and Settings.
 *
 * @module renderer/components/layout/Sidebar
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCharacterProfile } from '../../../shared/characters/catalog';
import { useAgentStore } from '../../stores/agent-store';
import { useChatStore } from '../../stores/chat-store';
import { useComputerStore } from '../../stores/computer-store';

export type AppView =
  | 'chat'
  | 'tasks'
  | 'computer'
  | 'study'
  | 'characters'
  | 'memory'
  | 'skills'
  | 'settings';

interface SidebarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
}

export default function Sidebar({ currentView, onNavigate }: SidebarProps) {
  const { t } = useTranslation();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const {
    conversations,
    currentConversationId,
    petSettings,
    createNewChat,
    loadConversation,
    deleteConversation,
  } = useChatStore();

  const pendingApprovalCount = useAgentStore(
    (s) => s.tasks.filter((task) => task.status === 'awaiting_approval').length
  );
  const isScreenActive = useComputerStore((s) => s.session.active);
  const activeChar = getCharacterProfile(petSettings.activeCharacterId);

  const formatRelativeTime = (timestamp: number): string => {
    const diffMin = Math.floor((Date.now() - timestamp) / 60_000);
    if (diffMin < 1) return t('sidebar.now');
    if (diffMin < 60) return t('sidebar.minutesAgo', { count: diffMin });
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return t('sidebar.hoursAgo', { count: diffHours });
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return t('sidebar.yesterday');
    return t('sidebar.daysAgo', { count: diffDays });
  };

  const handleNewChat = async () => {
    await createNewChat();
    onNavigate('chat');
  };

  const handleSelectConversation = async (id: string) => {
    await loadConversation(id);
    onNavigate('chat');
  };

  const handleDeleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await deleteConversation(id);
  };

  return (
    <aside className={`sidebar ${isCollapsed ? 'sidebar-collapsed' : ''}`}>
      <button
        type="button"
        className="sidebar-toggle"
        onClick={() => setIsCollapsed(!isCollapsed)}
        aria-label={isCollapsed ? t('sidebar.expand') : t('sidebar.collapse')}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
          <rect x="3" y="4" width="14" height="1.5" rx="0.75" />
          <rect x="3" y="9.25" width="14" height="1.5" rx="0.75" />
          <rect x="3" y="14.5" width="14" height="1.5" rx="0.75" />
        </svg>
      </button>

      <button
        type="button"
        className="sidebar-btn sidebar-btn-new"
        onClick={() => void handleNewChat()}
      >
        <span className="sidebar-icon">✨</span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.newChat')}</span>}
      </button>

      <button
        type="button"
        className={`sidebar-btn ${currentView === 'tasks' ? 'sidebar-btn-active' : ''}`}
        onClick={() => onNavigate('tasks')}
      >
        <span className="sidebar-icon">🤖</span>
        {!isCollapsed && (
          <span className="sidebar-label">
            {t('sidebar.tasksTab')}
            {pendingApprovalCount > 0 ? ` (${pendingApprovalCount})` : ''}
          </span>
        )}
      </button>

      <button
        type="button"
        className={`sidebar-btn ${currentView === 'computer' ? 'sidebar-btn-active' : ''}`}
        onClick={() => onNavigate('computer')}
      >
        <span className="sidebar-icon">{isScreenActive ? '🔴' : '🖥️'}</span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.computerTab')}</span>}
      </button>

      <button
        type="button"
        className={`sidebar-btn ${currentView === 'study' ? 'sidebar-btn-active' : ''}`}
        onClick={() => onNavigate('study')}
      >
        <span className="sidebar-icon">📚</span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.studyTab')}</span>}
      </button>

      <button
        type="button"
        className={`sidebar-btn ${currentView === 'characters' ? 'sidebar-btn-active' : ''}`}
        onClick={() => onNavigate('characters')}
      >
        <span className="sidebar-icon">{activeChar.emoji}</span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.charactersTab')}</span>}
      </button>

      <button
        type="button"
        className={`sidebar-btn ${currentView === 'memory' ? 'sidebar-btn-active' : ''}`}
        onClick={() => onNavigate('memory')}
      >
        <span className="sidebar-icon">🧠</span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.memoryTab')}</span>}
      </button>

      <button
        type="button"
        className={`sidebar-btn ${currentView === 'skills' ? 'sidebar-btn-active' : ''}`}
        onClick={() => onNavigate('skills')}
      >
        <span className="sidebar-icon">🧩</span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.skillsTab')}</span>}
      </button>

      <div className="sidebar-chats">
        {!isCollapsed && conversations.length === 0 && (
          <p className="sidebar-empty">{t('sidebar.empty')}</p>
        )}

        {!isCollapsed &&
          conversations.map((conv) => {
            const isActive = currentView === 'chat' && conv.id === currentConversationId;
            return (
              <div
                key={conv.id}
                role="button"
                tabIndex={0}
                className={`sidebar-conv-item ${isActive ? 'sidebar-conv-item-active' : ''}`}
                onClick={() => void handleSelectConversation(conv.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleSelectConversation(conv.id);
                  }
                }}
              >
                <div className="sidebar-conv-meta">
                  <span className="sidebar-conv-title">{conv.title}</span>
                  <span className="sidebar-conv-time">{formatRelativeTime(conv.updatedAt)}</span>
                </div>
                <button
                  type="button"
                  className="sidebar-conv-delete"
                  onClick={(e) => void handleDeleteConversation(e, conv.id)}
                  aria-label={`${t('sidebar.deleteChat')} ${conv.title}`}
                  title={t('sidebar.deleteChat')}
                >
                  ×
                </button>
              </div>
            );
          })}
      </div>

      <div className="sidebar-bottom">
        <button
          type="button"
          className={`sidebar-btn ${currentView === 'settings' ? 'sidebar-btn-active' : ''}`}
          onClick={() => onNavigate('settings')}
        >
          <span className="sidebar-icon">⚙️</span>
          {!isCollapsed && <span className="sidebar-label">{t('sidebar.settings')}</span>}
        </button>
      </div>
    </aside>
  );
}
