/**
 * Memory Center & Local Knowledge Base View (§9 & §13.3).
 *
 * Strictly separates Personal Memory (preferences, project, episodic) from
 * Local Indexed Knowledge Sources (user-selected folders with file/line citations).
 *
 * @module renderer/features/memory/MemoryView
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MemoryCategory, MemoryEntry, MemorySyncScope } from '../../../shared/types';
import { useChatStore } from '../../stores/chat-store';
import { useMemorySkillsStore } from '../../stores/memory-skills-store';
import { Select } from '../../components/ui';

type MemoryTab = MemoryCategory | 'privacy' | 'knowledge';

export default function MemoryView() {
  const { t, i18n } = useTranslation();
  const {
    memories,
    memorySettings,
    knowledgeSources,
    knowledgeHits,
    feedback,
    refreshMemory,
    refreshKnowledge,
    createMemory,
    updateMemory,
    removeMemory,
    clearMemoryCategory,
    updateMemorySettings,
    pickAndAddKnowledgeSource,
    reindexKnowledgeSource,
    removeKnowledgeSource,
    searchKnowledge,
    clearFeedback,
  } = useMemorySkillsStore();

  const currentConversationId = useChatStore((s) => s.currentConversationId);

  const [activeTab, setActiveTab] = useState<MemoryTab>('preferences');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newScope, setNewScope] = useState<MemorySyncScope>('local');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editScope, setEditScope] = useState<MemorySyncScope>('local');
  const [confirmClear, setConfirmClear] = useState(false);

  const [convExclusionInput, setConvExclusionInput] = useState('');
  const [folderExclusionInput, setFolderExclusionInput] = useState('');
  const [knowledgeQuery, setKnowledgeQuery] = useState('');

  useEffect(() => {
    void refreshMemory();
    void refreshKnowledge();
  }, [refreshMemory, refreshKnowledge]);

  useEffect(() => {
    setConfirmClear(false);
    setEditingId(null);
    clearFeedback();
  }, [activeTab, clearFeedback]);

  const locale = i18n.language === 'en' ? 'en-US' : 'ar-SA';
  const isCategoryTab =
    activeTab === 'preferences' || activeTab === 'project' || activeTab === 'episodic';
  const filteredMemories = isCategoryTab
    ? memories.filter((m) => m.category === activeTab)
    : [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCategoryTab) return;
    const ok = await createMemory({
      category: activeTab,
      title: newTitle,
      content: newContent,
      syncScope: activeTab === 'project' ? newScope : 'local',
    });
    if (ok) {
      setNewTitle('');
      setNewContent('');
    }
  };

  const beginEdit = (entry: MemoryEntry) => {
    setEditingId(entry.id);
    setEditTitle(entry.title);
    setEditContent(entry.content);
    setEditScope(entry.syncScope);
  };

  const handleSaveEdit = async (id: string) => {
    const ok = await updateMemory(id, {
      title: editTitle,
      content: editContent,
      syncScope: editScope,
    });
    if (ok) {
      setEditingId(null);
    }
  };

  const handleExcludeConv = async (convId: string) => {
    const trimmed = convId.trim();
    if (!trimmed) return;
    await updateMemorySettings({
      excludedConversationIds: [...memorySettings.excludedConversationIds, trimmed],
    });
    setConvExclusionInput('');
  };

  const handleRemoveExcludedConv = async (convId: string) => {
    await updateMemorySettings({
      excludedConversationIds: memorySettings.excludedConversationIds.filter((x) => x !== convId),
    });
  };

  const handleExcludeFolder = async () => {
    const trimmed = folderExclusionInput.trim();
    if (!trimmed) return;
    await updateMemorySettings({
      excludedFolders: [...memorySettings.excludedFolders, trimmed],
    });
    setFolderExclusionInput('');
  };

  const handleRemoveExcludedFolder = async (folder: string) => {
    await updateMemorySettings({
      excludedFolders: memorySettings.excludedFolders.filter((x) => x !== folder),
    });
  };

  const handleKnowledgeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await searchKnowledge(knowledgeQuery);
  };

  return (
    <div className="tasks-view">
      <div className="tasks-header">
        <div>
          <h2>{t('memory.title')}</h2>
          <p className="api-key-desc">{t('memory.subtitle')}</p>
        </div>
      </div>

      {feedback && (
        <div
          className={`settings-feedback ${
            feedback.ok ? 'settings-feedback-ok' : 'settings-feedback-err'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" className="chat-error-dismiss" onClick={clearFeedback}>
            ✕
          </button>
        </div>
      )}

      <div className="settings-tabs">
        {(['preferences', 'project', 'episodic', 'privacy', 'knowledge'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            className={`settings-tab ${activeTab === tab ? 'settings-tab-active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {t(`memory.tabs.${tab}`)}
          </button>
        ))}
      </div>

      <div className="settings-content">
        {isCategoryTab && (
          <>
            <form className="api-key-card" onSubmit={(e) => void handleCreate(e)}>
              <h4>{t('memory.addMemoryTitle')}</h4>
              <input
                type="text"
                className="api-key-input"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('memory.titlePlaceholder')}
              />
              <textarea
                className="memory-textarea"
                rows={2}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder={t('memory.contentPlaceholder')}
              />
              <div className="memory-form-footer">
                {activeTab === 'project' ? (
                  <div className="memory-inline-field">
                    <span>{t('memory.scopeLabel')}</span>
                    <Select
                      className="memory-select"
                      ariaLabel={t('memory.scopeLabel')}
                      value={newScope}
                      onChange={(val) => setNewScope(val as MemorySyncScope)}
                      options={[
                        { value: 'local', label: t('memory.scopeLocal') },
                        { value: 'cloud_eligible', label: t('memory.scopeCloud') },
                      ]}
                    />
                  </div>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!newTitle.trim() || !newContent.trim()}
                >
                  {t('memory.saveMemoryBtn')}
                </button>
              </div>
            </form>

            {filteredMemories.length > 0 && (
              <div className="memory-toolbar">
                {!confirmClear ? (
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={() => setConfirmClear(true)}
                  >
                    {t('memory.clearCategoryBtn')}
                  </button>
                ) : (
                  <div className="api-key-actions">
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => {
                        void clearMemoryCategory(activeTab);
                        setConfirmClear(false);
                      }}
                    >
                      {t('memory.confirmClearBtn')}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setConfirmClear(false)}
                    >
                      {t('memory.cancelBtn')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {filteredMemories.length === 0 ? (
              <div className="settings-info-card">
                <p>{t('memory.emptyCategory')}</p>
              </div>
            ) : (
              <div className="tasks-list">
                {filteredMemories.map((entry) => {
                  const isEditing = editingId === entry.id;
                  return (
                    <div key={entry.id} className="task-card">
                      {isEditing ? (
                        <>
                          <input
                            type="text"
                            className="api-key-input"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                          />
                          <textarea
                            className="memory-textarea"
                            rows={2}
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                          />
                          <div className="memory-form-footer">
                            {entry.category === 'project' ? (
                              <Select
                                className="memory-select"
                                ariaLabel={t('memory.scopeLabel')}
                                value={editScope}
                                onChange={(val) =>
                                  setEditScope(val as MemorySyncScope)
                                }
                                options={[
                                  { value: 'local', label: t('memory.scopeLocal') },
                                  { value: 'cloud_eligible', label: t('memory.scopeCloud') },
                                ]}
                              />
                            ) : (
                              <span />
                            )}
                            <div className="api-key-actions">
                              <button
                                type="button"
                                className="btn-primary"
                                onClick={() => void handleSaveEdit(entry.id)}
                              >
                                {t('memory.saveMemoryBtn')}
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => setEditingId(null)}
                              >
                                {t('memory.cancelBtn')}
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="task-card-header">
                            <div className="task-title-row">
                              <h4>{entry.title}</h4>
                              <span className="task-status-badge">
                                {entry.syncScope === 'cloud_eligible'
                                  ? t('memory.scopeCloud')
                                  : t('memory.scopeLocal')}
                              </span>
                              <span className="cap-badge">
                                {t('memory.sourceLabel')}: {entry.source}
                              </span>
                            </div>
                            <span className="api-key-desc">
                              {new Date(entry.updatedAt).toLocaleString(locale)}
                            </span>
                          </div>
                          <p className="memory-entry-body">{entry.content}</p>
                          <div className="api-key-actions">
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => beginEdit(entry)}
                            >
                              {t('memory.editBtn')}
                            </button>
                            <button
                              type="button"
                              className="btn-danger"
                              onClick={() => void removeMemory(entry.id)}
                            >
                              {t('memory.deleteBtn')}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {activeTab === 'privacy' && (
          <div className="companion-settings">
            <div className="api-key-card">
              <div className="toggle-list">
                <label className="toggle-row">
                  <span>{t('memory.captureToggle')}</span>
                  <input
                    type="checkbox"
                    checked={memorySettings.captureEnabled}
                    onChange={(e) =>
                      void updateMemorySettings({ captureEnabled: e.target.checked })
                    }
                  />
                </label>

                <label className="toggle-row">
                  <span>{t('memory.retrievalToggle')}</span>
                  <input
                    type="checkbox"
                    checked={memorySettings.retrievalEnabled}
                    onChange={(e) =>
                      void updateMemorySettings({ retrievalEnabled: e.target.checked })
                    }
                  />
                </label>
              </div>

              <div className="memory-inline-field">
                <span>{t('memory.defaultProjectScopeLabel')}</span>
                <Select
                  className="memory-select"
                  ariaLabel={t('memory.defaultProjectScopeLabel')}
                  value={memorySettings.defaultProjectScope}
                  onChange={(val) =>
                    void updateMemorySettings({
                      defaultProjectScope: val as MemorySyncScope,
                    })
                  }
                  options={[
                    { value: 'local', label: t('memory.scopeLocal') },
                    { value: 'cloud_eligible', label: t('memory.scopeCloud') },
                  ]}
                />
              </div>
            </div>

            <div className="api-key-card">
              <h4>{t('memory.excludedConvsTitle')}</h4>
              <div className="api-key-input-row">
                <input
                  type="text"
                  className="api-key-input"
                  value={convExclusionInput}
                  onChange={(e) => setConvExclusionInput(e.target.value)}
                  placeholder={t('memory.excludedConvPlaceholder')}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!convExclusionInput.trim()}
                  onClick={() => void handleExcludeConv(convExclusionInput)}
                >
                  {t('memory.addBtn')}
                </button>
                {currentConversationId &&
                  !memorySettings.excludedConversationIds.includes(currentConversationId) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleExcludeConv(currentConversationId)}
                    >
                      {t('memory.excludeCurrentConvBtn')}
                    </button>
                  )}
              </div>
              {memorySettings.excludedConversationIds.length === 0 ? (
                <p className="api-key-desc">{t('memory.noExcludedConvs')}</p>
              ) : (
                <div className="memory-chips">
                  {memorySettings.excludedConversationIds.map((id) => (
                    <span key={id} className="cap-badge bookmark-chip">
                      {id}
                      <button
                        type="button"
                        className="chat-error-dismiss"
                        onClick={() => void handleRemoveExcludedConv(id)}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="api-key-card">
              <h4>{t('memory.excludedFoldersTitle')}</h4>
              <div className="api-key-input-row">
                <input
                  type="text"
                  className="api-key-input"
                  value={folderExclusionInput}
                  onChange={(e) => setFolderExclusionInput(e.target.value)}
                  placeholder={t('memory.excludedFolderPlaceholder')}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!folderExclusionInput.trim()}
                  onClick={() => void handleExcludeFolder()}
                >
                  {t('memory.addBtn')}
                </button>
              </div>
              {memorySettings.excludedFolders.length === 0 ? (
                <p className="api-key-desc">{t('memory.noExcludedFolders')}</p>
              ) : (
                <div className="memory-chips">
                  {memorySettings.excludedFolders.map((folder) => (
                    <span key={folder} className="cap-badge bookmark-chip">
                      {folder}
                      <button
                        type="button"
                        className="chat-error-dismiss"
                        onClick={() => void handleRemoveExcludedFolder(folder)}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'knowledge' && (
          <div className="companion-settings">
            <div className="settings-feedback settings-feedback-ok">
              {t('memory.knowledgeBanner')}
            </div>

            <div className="memory-toolbar">
              <button
                type="button"
                className="btn-primary"
                onClick={() => void pickAndAddKnowledgeSource()}
              >
                {t('memory.addFolderBtn')}
              </button>
            </div>

            {knowledgeSources.length === 0 ? (
              <div className="settings-info-card">
                <p>{t('memory.noSources')}</p>
              </div>
            ) : (
              <div className="tasks-list">
                {knowledgeSources.map((src) => (
                  <div key={src.id} className="task-card">
                    <div className="task-card-header">
                      <div>
                        <h4>{src.name}</h4>
                        <p className="api-key-desc">{src.path}</p>
                      </div>
                      <div className="api-key-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void reindexKnowledgeSource(src.id)}
                        >
                          {t('memory.reindexBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => void removeKnowledgeSource(src.id)}
                        >
                          {t('memory.removeSourceBtn')}
                        </button>
                      </div>
                    </div>
                    <div className="memory-chips">
                      <span className="cap-badge">
                        {t('memory.filesCount', { count: src.fileCount })}
                      </span>
                      <span className="cap-badge">
                        {t('memory.chunksCount', { count: src.chunkCount })}
                      </span>
                      <span className="cap-badge">
                        {t('memory.lastIndexedLabel')}:{' '}
                        {new Date(src.lastIndexedAt).toLocaleString(locale)}
                      </span>
                      <span className="cap-badge">
                        {t('memory.excludedPatternsLabel')}: {src.excludedPatterns.join(', ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form className="api-key-card" onSubmit={(e) => void handleKnowledgeSearch(e)}>
              <div className="api-key-input-row">
                <input
                  type="text"
                  className="api-key-input"
                  value={knowledgeQuery}
                  onChange={(e) => setKnowledgeQuery(e.target.value)}
                  placeholder={t('memory.searchPlaceholder')}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!knowledgeQuery.trim()}
                >
                  {t('memory.searchBtn')}
                </button>
              </div>

              {knowledgeHits.length > 0 && (
                <div className="tasks-list">
                  <h5>{t('memory.hitsTitle')}</h5>
                  {knowledgeHits.map((hit, idx) => (
                    <div key={`${hit.filePath}-${hit.lineRange}-${idx}`} className="knowledge-hit">
                      <div className="task-title-row">
                        <strong>{hit.fileName}</strong>
                        <span className="task-status-badge">{hit.lineRange}</span>
                      </div>
                      <p className="api-key-desc">{hit.filePath}</p>
                      <pre className="knowledge-snippet">{hit.snippet}</pre>
                    </div>
                  ))}
                </div>
              )}

              {knowledgeHits.length === 0 && knowledgeQuery.trim() !== '' && (
                <p className="api-key-desc">{t('memory.noSearchHits')}</p>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
