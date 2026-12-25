/**
 * Sidebar — Simplified conversation-first navigation (Phase 1, §5).
 *
 * Keeps permanent navigation focused on:
 *  - New conversation
 *  - Conversation search & history
 *  - Active companion showroom shortcut
 *  - Settings entry
 *
 * Tasks, Screen Assist, and PDF/Study open as contextual drawers from Chat;
 * Memory and Skills live inside Settings.
 *
 * @module renderer/components/layout/Sidebar
 */

import React, { useMemo, useState } from 'react';
import {
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCharacterProfile } from '../../../shared/characters/catalog';
import CompanionCanvas from '../celestial/CompanionCanvas';
import { useChatStore } from '../../stores/chat-store';

export type AppView = 'chat' | 'characters' | 'settings';

interface SidebarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
}

export default function Sidebar({ currentView, onNavigate }: SidebarProps) {
  const { t, i18n } = useTranslation();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const {
    conversations,
    currentConversationId,
    petSettings,
    createNewChat,
    loadConversation,
    deleteConversation,
  } = useChatStore();

  const activeChar = getCharacterProfile(petSettings.activeCharacterId);
  const isEn = i18n.language === 'en';
  const activeCharName = isEn ? activeChar.nameEn : activeChar.nameAr;

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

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
      <div className="sidebar-header">
        {!isCollapsed && (
          <span className="sidebar-brand" dir="ltr">
            <span className="sidebar-brand-dot" aria-hidden="true" />
            Zack AI
          </span>
        )}
        <button
          type="button"
          className="sidebar-toggle"
          onClick={() => setIsCollapsed(!isCollapsed)}
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          title={isCollapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        >
          {isEn ? (
            isCollapsed ? (
              <PanelLeftOpen size={16} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={16} aria-hidden="true" />
            )
          ) : isCollapsed ? (
            <PanelRightOpen size={16} aria-hidden="true" />
          ) : (
            <PanelRightClose size={16} aria-hidden="true" />
          )}
        </button>
      </div>

      <button
        type="button"
        className="sidebar-btn sidebar-btn-new"
        onClick={() => void handleNewChat()}
      >
        <span className="sidebar-icon" aria-hidden="true">
          <Plus size={16} />
        </span>
        {!isCollapsed && <span className="sidebar-label">{t('sidebar.newChat')}</span>}
      </button>

      {!isCollapsed && conversations.length > 0 && (
        <div className="sidebar-search-wrap">
          <Search size={14} className="sidebar-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="sidebar-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            aria-label={t('sidebar.searchPlaceholder')}
          />
        </div>
      )}

      <div className="sidebar-chats">
        {!isCollapsed && conversations.length === 0 && (
          <p className="sidebar-empty">{t('sidebar.empty')}</p>
        )}

        {!isCollapsed && conversations.length > 0 && filteredConversations.length === 0 && (
          <p className="sidebar-empty">{t('sidebar.noSearchResults')}</p>
        )}

        {!isCollapsed &&
          filteredConversations.map((conv) => {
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
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
      </div>

      <div className="sidebar-bottom">
        <button
          type="button"
          className={`sidebar-btn ${currentView === 'chat' ? 'sidebar-btn-active' : ''}`}
          onClick={() => onNavigate('chat')}
          title={t('sidebar.chatTab')}
        >
          <span className="sidebar-icon" aria-hidden="true">
            <MessageSquare size={16} />
          </span>
          {!isCollapsed && <span className="sidebar-label">{t('sidebar.chatTab')}</span>}
        </button>

        <button
          type="button"
          className={`sidebar-btn ${currentView === 'characters' ? 'sidebar-btn-active' : ''}`}
          onClick={() => onNavigate('characters')}
          title={t('sidebar.companionShortcut')}
        >
          <span className="sidebar-icon" aria-hidden="true">
            <CompanionCanvas
              characterId={activeChar.id}
              styleMode={petSettings.visualStyle ?? 'glass'}
              emotion="idle"
              reducedMotion
              radiusRatio={0.68}
              className="sidebar-companion-mini"
            />
          </span>
          {!isCollapsed && (
            <span className="sidebar-label">
              {activeCharName}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`sidebar-btn ${currentView === 'settings' ? 'sidebar-btn-active' : ''}`}
          onClick={() => onNavigate('settings')}
          title={t('sidebar.settings')}
        >
          <span className="sidebar-icon" aria-hidden="true">
            <Settings size={16} />
          </span>
          {!isCollapsed && <span className="sidebar-label">{t('sidebar.settings')}</span>}
        </button>
      </div>
    </aside>
  );
}
