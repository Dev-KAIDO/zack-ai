/**
 * Routing Policy, Budget Caps, Usage Tracking & Optional Local AI (Ollama) Settings (§2.3 & §6).
 *
 * @module renderer/features/settings/RoutingAndLocalSettings
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DataSensitivity,
  OllamaStatus,
  RoutingDecision,
  RoutingPolicy,
  RoutingTaskType,
  UsageDailyLedger,
} from '../../../shared/types';
import { useChatStore } from '../../stores/chat-store';
import { Select } from '../../components/ui';

const TASK_TYPES: RoutingTaskType[] = [
  'chat',
  'coding',
  'reasoning',
  'document_analysis',
  'vision',
  'web_research',
  'tool_planning',
];

export default function RoutingAndLocalSettings() {
  const { t, i18n } = useTranslation();
  const { providers, refreshProviders, refreshRoutingPolicy } = useChatStore();

  const [policy, setPolicy] = useState<RoutingPolicy | null>(null);
  const [usage, setUsage] = useState<UsageDailyLedger | null>(null);
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [endpointInput, setEndpointInput] = useState('http://127.0.0.1:11434');
  const [busyOllama, setBusyOllama] = useState(false);

  const [previewTask, setPreviewTask] = useState<RoutingTaskType>('coding');
  const [previewSens, setPreviewSens] = useState<DataSensitivity>('standard');
  const [previewResult, setPreviewResult] = useState<RoutingDecision | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = async () => {
    const ai = window.electronAPI?.ai;
    if (!ai) return;
    const [p, u, ol] = await Promise.all([
      ai.getRoutingPolicy(),
      ai.getUsage(),
      ai.getOllamaStatus(),
    ]);
    if (p) setPolicy(p);
    if (u) setUsage(u);
    if (ol) {
      setOllama(ol);
      setEndpointInput(ol.endpoint);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const isEn = i18n.language === 'en';
  const configuredProviders = providers.filter((p) => p.isConfigured && p.models.length > 0);

  const patchPolicy = async (patch: Partial<RoutingPolicy>) => {
    const ai = window.electronAPI?.ai;
    if (!ai) return;
    const next = await ai.updateRoutingPolicy(patch);
    setPolicy(next);
    await refreshRoutingPolicy();
  };

  const moveProviderPriority = (idx: number, delta: -1 | 1) => {
    if (!policy) return;
    const order = [...policy.preferredProviderOrder];
    const target = idx + delta;
    if (target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    void patchPolicy({ preferredProviderOrder: order });
  };

  const handleSetPerTask = (task: RoutingTaskType, compositeKey: string) => {
    if (!policy) return;
    const nextMap = { ...policy.perTaskPreferences };
    if (!compositeKey) {
      delete nextMap[task];
    } else {
      const [providerId, ...rest] = compositeKey.split('::');
      nextMap[task] = { providerId, modelId: rest.join('::') };
    }
    void patchPolicy({ perTaskPreferences: nextMap });
  };

  const handleSaveOllamaEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    const ai = window.electronAPI?.ai;
    if (!ai) return;
    setBusyOllama(true);
    setFeedback(null);
    try {
      const status = await ai.setOllamaEndpoint(endpointInput);
      setOllama(status);
      await refreshProviders();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Invalid Ollama endpoint');
    } finally {
      setBusyOllama(false);
    }
  };

  const handleRefreshOllama = async () => {
    const ai = window.electronAPI?.ai;
    if (!ai) return;
    setBusyOllama(true);
    try {
      const status = await ai.refreshOllamaModels();
      setOllama(status);
      await refreshProviders();
    } finally {
      setBusyOllama(false);
    }
  };

  const handlePreview = async () => {
    const ai = window.electronAPI?.ai;
    if (!ai) return;
    const res = await ai.previewRoute({
      taskType: previewTask,
      sensitivity: previewSens,
      requireTools: previewTask === 'tool_planning',
      requireVision: previewTask === 'vision',
    });
    setPreviewResult(res);
  };

  const handleResetUsage = async () => {
    const ai = window.electronAPI?.ai;
    if (!ai) return;
    const fresh = await ai.resetUsage();
    setUsage(fresh);
  };

  if (!policy) {
    return null;
  }

  return (
    <div className="companion-settings">
      {feedback && (
        <div className="settings-feedback settings-feedback-err">
          <span>{feedback}</span>
        </div>
      )}

      {/* 1. Routing Mode & Privacy Policy */}
      <div className="api-key-card">
        <div className="api-key-card-header">
          <div>
            <h4>{t('routing.modeTitle')}</h4>
            <p className="api-key-desc">{t('routing.modeDesc')}</p>
          </div>
        </div>

        <div className="language-picker">
          <button
            type="button"
            className={`lang-btn ${policy.mode === 'auto' ? 'lang-btn-active' : ''}`}
            onClick={() => void patchPolicy({ mode: 'auto' })}
          >
            {t('routing.modeAuto')}
          </button>
          <button
            type="button"
            className={`lang-btn ${policy.mode === 'manual' ? 'lang-btn-active' : ''}`}
            onClick={() => void patchPolicy({ mode: 'manual' })}
          >
            {t('routing.modeManual')}
          </button>
        </div>

        <div className="toggle-list">
          <label className="toggle-row">
            <span>{t('routing.allowFallbackLabel')}</span>
            <input
              type="checkbox"
              checked={policy.allowFallback}
              onChange={(e) => void patchPolicy({ allowFallback: e.target.checked })}
            />
          </label>
          <label className="toggle-row">
            <span>{t('routing.localOnlyLabel')}</span>
            <input
              type="checkbox"
              checked={policy.localOnly}
              onChange={(e) => void patchPolicy({ localOnly: e.target.checked })}
            />
          </label>
          <label className="toggle-row">
            <span>{t('routing.sensitiveLocalLabel')}</span>
            <input
              type="checkbox"
              checked={policy.routeSensitiveToLocalOnly}
              onChange={(e) => void patchPolicy({ routeSensitiveToLocalOnly: e.target.checked })}
            />
          </label>
          <label className="toggle-row">
            <span>{t('routing.allowSensitiveCloudFallbackLabel')}</span>
            <input
              type="checkbox"
              checked={policy.allowCloudFallbackOnSensitive}
              onChange={(e) =>
                void patchPolicy({ allowCloudFallbackOnSensitive: e.target.checked })
              }
            />
          </label>
        </div>
      </div>

      {/* 2. Optional Local AI (Ollama) */}
      <div className="api-key-card">
        <div className="api-key-card-header">
          <div>
            <div className="api-key-title-row">
              <h4>{t('routing.ollamaTitle')}</h4>
              <span
                className={`api-key-status ${
                  ollama?.available && ollama.models.length > 0
                    ? 'api-key-status-ok'
                    : 'api-key-status-missing'
                }`}
              >
                {ollama?.available && ollama.models.length > 0
                  ? t('routing.ollamaReady')
                  : t('routing.ollamaOffline')}
              </span>
            </div>
            <p className="api-key-desc">{t('routing.ollamaDesc')}</p>
          </div>
          <button
            type="button"
            className="btn-secondary"
            disabled={busyOllama}
            onClick={() => void handleRefreshOllama()}
          >
            {t('routing.ollamaRefreshBtn')}
          </button>
        </div>

        <form className="api-key-input-row" onSubmit={(e) => void handleSaveOllamaEndpoint(e)}>
          <input
            type="url"
            className="api-key-input"
            value={endpointInput}
            onChange={(e) => setEndpointInput(e.target.value)}
            dir="ltr"
            placeholder="http://127.0.0.1:11434"
          />
          <button type="submit" className="btn-primary" disabled={busyOllama}>
            {t('routing.ollamaSaveBtn')}
          </button>
        </form>

        {ollama && (
          <>
            <p className="api-key-desc">{ollama.hardwareCaveat}</p>
            {ollama.error && (
              <div className="settings-feedback settings-feedback-err">{ollama.error}</div>
            )}
            {ollama.models.length > 0 && (
              <div className="memory-chips">
                {ollama.models.map((m) => (
                  <span key={m.id} className="cap-badge">
                    🦙 {m.id}
                    {m.capabilities.vision ? ' · Vision' : ''}
                    {m.capabilities.functionCalling ? ' · Tools' : ''}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* 3. Preferred Provider Priority & Per-Task Overrides */}
      <div className="api-key-card">
        <h4>{t('routing.priorityTitle')}</h4>
        <div className="routing-priority-list">
          {policy.preferredProviderOrder.map((pid, idx) => (
            <div key={pid} className="routing-priority-row">
              <span>
                #{idx + 1} · <strong>{pid}</strong>
              </span>
              <div className="api-key-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={idx === 0}
                  onClick={() => moveProviderPriority(idx, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={idx === policy.preferredProviderOrder.length - 1}
                  onClick={() => moveProviderPriority(idx, 1)}
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
        </div>

        <h4>{t('routing.perTaskTitle')}</h4>
        <div className="routing-pertask-grid">
          {TASK_TYPES.map((task) => {
            const pref = policy.perTaskPreferences[task];
            const val = pref ? `${pref.providerId}::${pref.modelId}` : '';
            return (
              <div key={task} className="routing-pertask-row">
                <span>{t(`routing.tasks.${task}`)}</span>
                <Select
                  className="memory-select"
                  ariaLabel={t(`routing.tasks.${task}`)}
                  value={val}
                  onChange={(nextVal) => handleSetPerTask(task, nextVal)}
                  options={[{ value: '', label: t('routing.autoByCapability') }]}
                  groups={configuredProviders.map((prov) => ({
                    label: isEn ? prov.name : prov.nameAr,
                    options: prov.models.map((m) => ({
                      value: `${prov.id}::${m.id}`,
                      label: m.name,
                    })),
                  }))}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Budget Caps & Daily Estimated Usage */}
      <div className="api-key-card">
        <div className="task-card-header">
          <div>
            <h4>{t('routing.budgetTitle')}</h4>
            <p className="api-key-desc">{t('routing.budgetDesc')}</p>
          </div>
          <button type="button" className="btn-secondary" onClick={() => void handleResetUsage()}>
            {t('routing.resetUsageBtn')}
          </button>
        </div>

        <div className="voice-sliders">
          <label className="voice-slider-row">
            <span>{t('routing.maxCostUsdLabel')}</span>
            <input
              type="number"
              min={0}
              step={0.5}
              className="api-key-input"
              value={policy.maxEstimatedCostUsdPerDay}
              onChange={(e) =>
                void patchPolicy({
                  maxEstimatedCostUsdPerDay: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </label>
          <label className="voice-slider-row">
            <span>{t('routing.maxTokensLabel')}</span>
            <input
              type="number"
              min={0}
              step={10000}
              className="api-key-input"
              value={policy.maxTokensPerDay}
              onChange={(e) =>
                void patchPolicy({
                  maxTokensPerDay: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </label>
        </div>

        {usage && (
          <div className="memory-chips">
            <span className="cap-badge">📅 {usage.date}</span>
            <span className="cap-badge">
              {t('routing.requestsCount', { count: usage.requestCount })}
            </span>
            <span className="cap-badge">
              {t('routing.tokensUsed', { count: usage.totalTokens })}
            </span>
            <span className="cap-badge">
              {t('routing.estimatedCost', { usd: usage.estimatedCostUsd.toFixed(4) })}
            </span>
          </div>
        )}
      </div>

      {/* 5. Observable Route Previewer */}
      <div className="api-key-card">
        <h4>{t('routing.previewTitle')}</h4>
        <div className="api-key-input-row">
          <Select
            className="memory-select"
            ariaLabel={t('routing.previewTitle')}
            value={previewTask}
            onChange={(val) => setPreviewTask(val as RoutingTaskType)}
            options={TASK_TYPES.map((task) => ({
              value: task,
              label: t(`routing.tasks.${task}`),
            }))}
          />
          <Select
            className="memory-select"
            ariaLabel={t('routing.sensStandard')}
            value={previewSens}
            onChange={(val) => setPreviewSens(val as DataSensitivity)}
            options={[
              { value: 'standard', label: t('routing.sensStandard') },
              { value: 'sensitive', label: t('routing.sensSensitive') },
            ]}
          />
          <button type="button" className="btn-primary" onClick={() => void handlePreview()}>
            {t('routing.previewBtn')}
          </button>
        </div>

        {previewResult && (
          <div
            className={`settings-feedback ${
              previewResult.blockedReason ? 'settings-feedback-err' : 'settings-feedback-ok'
            }`}
          >
            {previewResult.blockedReason ? (
              <span>{previewResult.blockedReason}</span>
            ) : (
              <span>
                <strong>
                  {(() => {
                    const p = providers.find((x) => x.id === previewResult.providerId);
                    const pLabel = p ? (isEn ? p.name : p.nameAr) : previewResult.providerId;
                    return `${pLabel} / ${previewResult.modelName || previewResult.modelId}`;
                  })()}
                </strong>{' '}
                — {previewResult.reason}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
