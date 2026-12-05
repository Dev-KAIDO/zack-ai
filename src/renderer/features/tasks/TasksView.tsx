/**
 * Tasks & Agent Manager View — Launch bounded multi-step tasks, inspect
 * live tool execution, approve/reject risky changes, manage approved folders,
 * undo reversible file operations, and inspect the audit trail.
 *
 * @module renderer/features/tasks/TasksView
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentTaskStatus } from '../../../shared/types';
import { useAgentStore } from '../../stores/agent-store';
import { useChatStore } from '../../stores/chat-store';
import { useMemorySkillsStore } from '../../stores/memory-skills-store';
import { Select } from '../../components/ui';

type TasksTab = 'runs' | 'roots' | 'rollback' | 'audit';

const ACTIVE_STATUSES: ReadonlySet<AgentTaskStatus> = new Set([
  'queued',
  'planning',
  'awaiting_approval',
  'running',
  'verifying',
]);

export default function TasksView() {
  const { t, i18n } = useTranslation();
  const {
    tasks,
    approvedRoots,
    rollbacks,
    auditLog,
    commandPolicy,
    feedback,
    refreshAll,
    setCommandPolicy,
    startTask,
    cancelTask,
    respondApproval,
    pickAndAddApprovedRoot,
    removeApprovedRoot,
    undoRollback,
    clearFeedback,
  } = useAgentStore();

  const {
    hasConfiguredProvider,
    hasLocalProvider,
    isOnline,
    selectedProviderId,
    selectedModelId,
  } = useChatStore();
  const skills = useMemorySkillsStore((s) => s.skills);
  const refreshSkills = useMemorySkillsStore((s) => s.refreshSkills);

  const [activeTab, setActiveTab] = useState<TasksTab>('runs');
  const [goal, setGoal] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [isLaunching, setIsLaunching] = useState(false);

  useEffect(() => {
    void refreshAll();
    void refreshSkills();
  }, [refreshAll, refreshSkills]);

  const locale = i18n.language === 'en' ? 'en-US' : 'ar-SA';
  const enabledSkills = skills.filter((s) => s.enabled);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = goal.trim();
    if (!clean || isLaunching) return;

    setIsLaunching(true);
    try {
      await startTask(clean, {
        providerId: selectedProviderId,
        model: selectedModelId,
        skillId: selectedSkillId || undefined,
      });
      setGoal('');
      setActiveTab('runs');
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <div className="tasks-view">
      <div className="tasks-header">
        <div>
          <h2>{t('tasks.title')}</h2>
          <p className="api-key-desc">{t('tasks.subtitle')}</p>
        </div>
      </div>

      {/* Goal Launcher */}
      <form className="tasks-launcher" onSubmit={(e) => void handleStart(e)}>
        <input
          type="text"
          className="api-key-input"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder={t('tasks.goalPlaceholder')}
          disabled={isLaunching}
        />
        <Select
          className="memory-select tasks-skill-select"
          value={selectedSkillId}
          onChange={setSelectedSkillId}
          disabled={isLaunching}
          ariaLabel={t('tasks.skillLabel')}
          options={[
            { value: '', label: t('tasks.noSkillOption') },
            ...enabledSkills.map((sk) => ({
              value: sk.id,
              label: i18n.language === 'en' ? sk.name : sk.nameAr,
            })),
          ]}
        />
        <button
          type="submit"
          className="btn-primary"
          disabled={!goal.trim() || isLaunching || !hasConfiguredProvider || (!isOnline && !hasLocalProvider)}
        >
          {isLaunching ? t('tasks.starting') : t('tasks.startBtn')}
        </button>
      </form>

      {(!hasConfiguredProvider || !isOnline) && (
        <div className="settings-feedback settings-feedback-err">{t('tasks.needKeyOrOnline')}</div>
      )}

      {feedback && (
        <div className="chat-error">
          <span>{feedback}</span>
          <button type="button" className="chat-error-dismiss" onClick={clearFeedback}>
            {t('chat.dismissError')}
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="settings-tabs">
        <button
          type="button"
          className={`settings-tab ${activeTab === 'runs' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('runs')}
        >
          {t('tasks.tabs.runs')} ({tasks.length})
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'roots' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('roots')}
        >
          {t('tasks.tabs.roots')} ({approvedRoots.length})
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'rollback' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('rollback')}
        >
          {t('tasks.tabs.rollback')} ({rollbacks.length})
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'audit' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          {t('tasks.tabs.audit')} ({auditLog.length})
        </button>
      </div>

      {/* Tab Content */}
      <div className="settings-content">
        {activeTab === 'runs' && (
          <div className="tasks-list">
            {tasks.length === 0 && <p className="sidebar-empty">{t('tasks.noTasks')}</p>}

            {tasks.map((task) => {
              const isActive = ACTIVE_STATUSES.has(task.status);
              return (
                <div key={task.id} className="task-card">
                  <div className="task-card-header">
                    <div>
                      <div className="task-title-row">
                        <span className={`task-status-badge task-status-${task.status}`}>
                          {t(`tasks.statuses.${task.status}`)}
                        </span>
                        {(task.replansUsed ?? 0) > 0 && (
                          <span className="cap-badge">
                            {t('tasks.replanBadge', { count: task.replansUsed })}
                          </span>
                        )}
                        <h4>{task.goal}</h4>
                      </div>
                      <span className="sidebar-conv-time">
                        {new Date(task.createdAt).toLocaleString(locale)}
                      </span>
                    </div>
                    {isActive && (
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => void cancelTask(task.id)}
                      >
                        {t('tasks.cancelBtn')}
                      </button>
                    )}
                  </div>

                  {/* Pending Approval Box */}
                  {task.pendingApproval && (
                    <div className="approval-card">
                      <div className="approval-header">
                        <strong>⚠️ {t('tasks.approvalTitle')}</strong>
                        <span className={`risk-badge risk-${task.pendingApproval.riskLevel}`}>
                          {t(`tasks.risk.${task.pendingApproval.riskLevel}`)}
                        </span>
                      </div>
                      <p className="approval-summary">{task.pendingApproval.summary}</p>
                      <pre className="approval-preview" dir="ltr">
                        {task.pendingApproval.preview}
                      </pre>
                      <div className="api-key-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() =>
                            void respondApproval(task.id, task.pendingApproval!.id, true)
                          }
                        >
                          {t('tasks.approveBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() =>
                            void respondApproval(task.id, task.pendingApproval!.id, false)
                          }
                        >
                          {t('tasks.rejectBtn')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Steps Timeline */}
                  {task.steps.length > 0 && (
                    <div className="task-steps">
                      {task.steps.map((step) => (
                        <div key={step.id} className="task-step-row">
                          <div className="task-step-top">
                            <span>
                              {step.index + 1}. {step.title}
                            </span>
                            <div className="task-step-badges">
                              {step.toolName && <code className="cap-badge">{step.toolName}</code>}
                              <span className={`risk-badge risk-${step.riskLevel}`}>
                                {t(`tasks.risk.${step.riskLevel}`)}
                              </span>
                              {step.verified && (
                                <span className="cap-badge">{t('tasks.verifiedBadge')} ✓</span>
                              )}
                            </div>
                          </div>
                          {step.actualOutcome && (
                            <pre className="step-output" dir="ltr">
                              {step.actualOutcome.length > 500
                                ? `${step.actualOutcome.slice(0, 500)}...`
                                : step.actualOutcome}
                            </pre>
                          )}
                          {step.error && <p className="step-error">{step.error}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {task.summaryReport && (
                    <div className="task-report">
                      <strong>{t('tasks.reportTitle')}</strong>
                      <pre>{task.summaryReport}</pre>
                    </div>
                  )}

                  {(() => {
                    const reversibleEntries = task.steps
                      .map((s) => s.rollbackId)
                      .filter((id): id is string => Boolean(id))
                      .map((id) => rollbacks.find((r) => r.id === id))
                      .filter(
                        (r): r is NonNullable<typeof r> =>
                          Boolean(r?.reversible && !r.undone)
                      );
                    if (reversibleEntries.length === 0) return null;
                    return (
                      <div className="task-card-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={async () => {
                            for (const rb of [...reversibleEntries].reverse()) {
                              await undoRollback(rb.id);
                            }
                          }}
                        >
                          {t('tasks.undoTaskChangeBtn', { count: reversibleEntries.length })}
                        </button>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'roots' && (
          <div className="settings-stack">
            <div className="settings-info-card">
              <div className="api-key-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void pickAndAddApprovedRoot()}
                >
                  {t('tasks.addRootBtn')}
                </button>
              </div>
              {approvedRoots.length === 0 ? (
                <p className="api-key-desc">{t('tasks.noRoots')}</p>
              ) : (
                <div className="roots-list">
                  {approvedRoots.map((root) => (
                    <div key={root.id} className="root-row">
                      <code dir="ltr">{root.path}</code>
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => void removeApprovedRoot(root.id)}
                      >
                        {t('tasks.removeRootBtn')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {commandPolicy && (
              <div className="settings-info-card">
                <h4>{t('tasks.commandPolicyTitle')}</h4>
                <label className="toggle-row">
                  <span>{t('tasks.commandPolicyToggle')}</span>
                  <input
                    type="checkbox"
                    checked={commandPolicy.enabled}
                    onChange={(e) => void setCommandPolicy(e.target.checked)}
                  />
                </label>
                <p className="api-key-desc">
                  {t('tasks.commandPolicyScopeNote', {
                    tools: commandPolicy.allowedExecutables.join(', '),
                  })}
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'rollback' && (
          <div className="tasks-list">
            {rollbacks.length === 0 && <p className="sidebar-empty">{t('tasks.noRollbacks')}</p>}
            {rollbacks.map((entry) => (
              <div key={entry.id} className="root-row">
                <div className="rollback-info">
                  <div>
                    <code className="cap-badge">{entry.operation.toUpperCase()}</code>{' '}
                    <code dir="ltr">{entry.targetPath}</code>
                  </div>
                  {entry.secondaryPath && (
                    <span className="sidebar-conv-time" dir="ltr">
                      ← {entry.secondaryPath}
                    </span>
                  )}
                  {!entry.reversible && entry.reasonIfIrreversible && (
                    <span className="step-error">{entry.reasonIfIrreversible}</span>
                  )}
                </div>
                {entry.undone ? (
                  <span className="cap-badge">{t('tasks.undoneBadge')}</span>
                ) : entry.reversible ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void undoRollback(entry.id)}
                  >
                    {t('tasks.undoBtn')}
                  </button>
                ) : (
                  <span className="risk-badge risk-high">{t('tasks.irreversibleBadge')}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="tasks-list">
            {auditLog.length === 0 && <p className="sidebar-empty">{t('tasks.noAudit')}</p>}
            {auditLog.map((ev) => (
              <div key={ev.id} className="root-row">
                <div className="rollback-info">
                  <div>
                    <span className={`risk-badge risk-${ev.riskLevel}`}>{ev.category}</span>{' '}
                    <strong>{ev.action}</strong> — <span dir="ltr">{ev.detail}</span>
                  </div>
                  <span className="sidebar-conv-time">
                    {new Date(ev.timestamp).toLocaleString(locale)} · {ev.outcome}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
