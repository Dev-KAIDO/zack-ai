/**
 * API Key & Model Settings — Manage AI provider credentials and select models.
 *
 * Keys are sent once to the Main Process via IPC and stored encrypted via
 * Electron `safeStorage`. Keys are never returned to the renderer.
 *
 * @module renderer/features/settings/ApiKeySettings
 */

import React, { useState } from 'react';
import type { AIModelInfo } from '../../../shared/types';
import { useChatStore } from '../../stores/chat-store';

function formatContextWindow(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 1_000_000)}M سياق`;
  return `${Math.round(tokens / 1_000)}K سياق`;
}

export default function ApiKeySettings() {
  const {
    providers,
    selectedProviderId,
    selectedModelId,
    refreshProviders,
    setSelectedModel,
  } = useChatStore();

  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    providerId: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSaveKey = async (providerId: string) => {
    const rawKey = (keyInputs[providerId] ?? '').trim();
    if (!rawKey) {
      setFeedback({
        providerId,
        type: 'error',
        message: 'الرجاء إدخال مفتاح API أولاً.',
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
          message: 'تم التحقق من المفتاح وحفظه بتشفير النظام بنجاح ✅',
        });
      } else {
        setFeedback({
          providerId,
          type: 'error',
          message: 'المفتاح غير صالح أو مرفوض من المزود. تأكد منه وحاول مرة أخرى.',
        });
      }
    } catch (err) {
      setFeedback({
        providerId,
        type: 'error',
        message: err instanceof Error ? err.message : 'تعذر التحقق من المفتاح.',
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
        message: 'تم حذف المفتاح من الجهاز.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="api-key-settings">
      <div className="settings-section-intro">
        <h3>مزودو الذكاء الاصطناعي والنماذج</h3>
        <p>
          تُحفظ مفاتيح API محلياً داخل العملية الرئيسية فقط باستخدام تشفير نظام التشغيل (safeStorage)،
          ولا تصل أبداً إلى واجهة العرض أو السجلات.
        </p>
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
                  <h4>{provider.name}</h4>
                  <span
                    className={`api-key-status ${
                      provider.isConfigured ? 'api-key-status-ok' : 'api-key-status-missing'
                    }`}
                  >
                    {provider.isConfigured ? 'مفعّل ✅' : 'غير مُعد ❌'}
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
                الحصول على مفتاح ↗
              </a>
            </div>

            <div className="api-key-input-row">
              <input
                type={isVisible ? 'text' : 'password'}
                className="api-key-input"
                value={inputVal}
                onChange={(e) =>
                  setKeyInputs((prev) => ({ ...prev, [provider.id]: e.target.value }))
                }
                placeholder={
                  provider.isConfigured
                    ? 'أدخل مفتاحاً جديداً لاستبدال المفتاح المحفوظ...'
                    : 'أدخل مفتاح Gemini API (يبدأ بـ AIza...)'
                }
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
                {isVisible ? 'إخفاء' : 'إظهار'}
              </button>
            </div>

            <div className="api-key-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleSaveKey(provider.id)}
                disabled={isBusy || !inputVal.trim()}
              >
                {isBusy ? 'جاري التحقق...' : 'حفظ والتحقق'}
              </button>

              {provider.isConfigured && (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => handleRemoveKey(provider.id)}
                  disabled={isBusy}
                >
                  حذف المفتاح
                </button>
              )}
            </div>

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

            {/* Model selection & capability metadata */}
            <div className="model-catalog-section">
              <h5>النموذج النشط والقدرات المتاحة:</h5>
              <div className="model-list">
                {provider.models.map((model: AIModelInfo) => {
                  const isSelected =
                    selectedProviderId === provider.id && selectedModelId === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      className={`model-card ${isSelected ? 'model-card-active' : ''}`}
                      onClick={() => setSelectedModel(provider.id, model.id)}
                    >
                      <div className="model-card-top">
                        <span className="model-name">{model.name}</span>
                        <span className="model-context">
                          {formatContextWindow(model.contextWindow)}
                        </span>
                      </div>
                      <div className="model-caps">
                        {model.capabilities.streaming && <span className="cap-badge">Streaming</span>}
                        {model.capabilities.vision && <span className="cap-badge">Vision</span>}
                        {model.capabilities.functionCalling && <span className="cap-badge">Tools</span>}
                        {model.capabilities.codeExecution && <span className="cap-badge">Code</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
