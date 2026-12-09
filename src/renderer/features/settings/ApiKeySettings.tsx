/**
 * API Key & Model Settings — Manage AI provider credentials and select models.
 *
 * @module renderer/features/settings/ApiKeySettings
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AIModelInfo } from '../../../shared/types';
import { useChatStore } from '../../stores/chat-store';

export default function ApiKeySettings() {
  const { t, i18n } = useTranslation();
  const {
    providers,
    selectedProviderId,
    selectedModelId,
    refreshProviders,
    setSelectedModel,
  } = useChatStore();
  const isEn = i18n.language === 'en';

  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    providerId: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const formatContextWindow = (tokens: number): string => {
    if (tokens >= 1_000_000) {
      return t('apiKeys.contextM', { count: Math.round(tokens / 1_000_000) });
    }
    return t('apiKeys.contextK', { count: Math.round(tokens / 1_000) });
  };

  const getKeyPlaceholder = (providerId: string, isConfigured: boolean): string => {
    if (isConfigured) return t('apiKeys.placeholderReplace');
    if (providerId === 'gemini') return t('apiKeys.placeholderGemini');
    if (providerId === 'openai') return t('apiKeys.placeholderOpenai');
    if (providerId === 'anthropic') return t('apiKeys.placeholderAnthropic');
    return t('apiKeys.placeholderNew');
  };

  const handleSaveKey = async (providerId: string) => {
    const rawKey = (keyInputs[providerId] ?? '').trim();
    if (!rawKey) {
      setFeedback({
        providerId,
        type: 'error',
        message: t('apiKeys.enterKeyFirst'),
      });
      return;
    }

    setBusyProvider(providerId);
    setFeedback(null);

    try {
      const ok = await window.electronAPI.ai.configureProvider(providerId, rawKey);
      if (ok) {
        setKeyInputs((prev) => ({ ...prev, [providerId]: '' }));
        await refreshProviders();
        setFeedback({
          providerId,
          type: 'success',
          message: t('apiKeys.saveSuccess'),
        });
      } else {
        setFeedback({
          providerId,
          type: 'error',
          message: t('apiKeys.saveRejected'),
        });
      }
    } catch (err) {
      setFeedback({
        providerId,
        type: 'error',
        message: err instanceof Error ? err.message : t('apiKeys.verifyFailed'),
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleRemoveKey = async (providerId: string) => {
    setBusyProvider(providerId);
    setFeedback(null);
    try {
      await window.electronAPI.ai.removeKey(providerId);
      await refreshProviders();
      setFeedback({
        providerId,
        type: 'success',
        message: t('apiKeys.removedSuccess'),
      });
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="api-key-settings">
      <div className="settings-section-intro">
        <h3>{t('apiKeys.introTitle')}</h3>
        <p>{t('apiKeys.introDesc')}</p>
      </div>

      {providers.map((provider) => {
        const isBusy = busyProvider === provider.id;
        const inputVal = keyInputs[provider.id] ?? '';
        const isVisible = Boolean(showKey[provider.id]);
        const providerFeedback = feedback?.providerId === provider.id ? feedback : null;

        return (
          <div key={provider.id} className="api-key-card">
            <div className="api-key-card-header">
              <div>
                <div className="api-key-title-row">
                  <h4>{isEn ? provider.name : provider.nameAr}</h4>
                  <span
                    className={`api-key-status ${
                      provider.isConfigured ? 'api-key-status-ok' : 'api-key-status-missing'
                    }`}
                  >
                    {provider.isConfigured ? t('apiKeys.configured') : t('apiKeys.notConfigured')}
                  </span>
                </div>
                <p className="api-key-desc">{provider.description}</p>
              </div>
              <a
                href={provider.website}
                target="_blank"
                rel="noreferrer"
                className="api-key-link"
              >
                {t('apiKeys.getKeyLink')}
              </a>
            </div>

            {provider.requiresApiKey !== false ? (
              <>
                <div className="api-key-input-row">
                  <input
                    type={isVisible ? 'text' : 'password'}
                    className="api-key-input"
                    value={inputVal}
                    onChange={(e) =>
                      setKeyInputs((prev) => ({ ...prev, [provider.id]: e.target.value }))
                    }
                    placeholder={getKeyPlaceholder(provider.id, provider.isConfigured)}
                    dir="ltr"
                    disabled={isBusy}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      setShowKey((prev) => ({ ...prev, [provider.id]: !prev[provider.id] }))
                    }
                  >
                    {isVisible ? t('apiKeys.hide') : t('apiKeys.show')}
                  </button>
                </div>

                <div className="api-key-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handleSaveKey(provider.id)}
                    disabled={isBusy || !inputVal.trim()}
                  >
                    {isBusy ? t('apiKeys.verifying') : t('apiKeys.saveAndVerify')}
                  </button>

                  {provider.isConfigured && (
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => void handleRemoveKey(provider.id)}
                      disabled={isBusy}
                    >
                      {t('apiKeys.removeKey')}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="api-key-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void refreshProviders()}
                >
                  {t('routing.ollamaRefreshBtn')}
                </button>
              </div>
            )}

            {providerFeedback && (
              <div
                className={`settings-feedback ${
                  providerFeedback.type === 'success'
                    ? 'settings-feedback-ok'
                    : 'settings-feedback-err'
                }`}
              >
                {providerFeedback.message}
              </div>
            )}

            {provider.isConfigured ? (
              <div className="model-catalog-section">
                <div className="task-card-header">
                  <h5>{t('apiKeys.activeModelTitle')}</h5>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={isBusy}
                    onClick={() => void refreshProviders()}
                  >
                    {t('apiKeys.refreshModelsBtn')}
                  </button>
                </div>
                <div className="model-list">
                  {provider.models.map((model: AIModelInfo) => {
                    const isSelected =
                      selectedProviderId === provider.id && selectedModelId === model.id;
                    return (
                      <div
                        key={model.id}
                        className={`model-card ${isSelected ? 'model-card-active' : ''}`}
                      >
                        <button
                          type="button"
                          className="model-card-select-area"
                          onClick={() => setSelectedModel(provider.id, model.id)}
                        >
                          <div className="model-card-top">
                            <span className="model-name">{model.name}</span>
                            <span className="model-context">
                              {formatContextWindow(model.contextWindow)}
                            </span>
                          </div>
                          <div className="model-caps">
                            {model.capabilities.isLocal && <span className="cap-badge">Local</span>}
                            {model.capabilities.streaming && <span className="cap-badge">Streaming</span>}
                            {model.capabilities.vision && <span className="cap-badge">Vision</span>}
                            {model.capabilities.functionCalling && <span className="cap-badge">Tools</span>}
                            {model.capabilities.codeExecution && <span className="cap-badge">Code</span>}
                            {model.capabilities.reasoningTier === 'high' && (
                              <span className="cap-badge">High Reasoning</span>
                            )}
                            {!model.capabilities.isLocal &&
                              typeof model.capabilities.estimatedCostPer1MTokensUsd === 'number' && (
                                <span className="cap-badge" dir="ltr">
                                  {t('apiKeys.costEstLabel', {
                                    usd: model.capabilities.estimatedCostPer1MTokensUsd.toFixed(2),
                                  })}
                                </span>
                              )}
                          </div>
                        </button>
                        <details className="model-tech-details">
                          <summary>{t('apiKeys.techDetails')}</summary>
                          <code dir="ltr">{model.id}</code>
                        </details>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="api-key-desc">{t('apiKeys.configureToViewModels')}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
