/**
 * Screen Assistance & Guided Computer View — Permission-gated capture,
 * exact screenshot transparency, redacted UI Automation element preview,
 * step-by-step guidance, and explicit action approval + verification.
 *
 * @module renderer/features/computer-use/ComputerAssistView
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '../../stores/chat-store';
import { useComputerStore } from '../../stores/computer-store';
import { Select } from '../../components/ui';

export default function ComputerAssistView() {
  const { t } = useTranslation();
  const {
    sources,
    selectedSourceId,
    includeAccessibility,
    durationMinutes,
    intervalSeconds,
    session,
    latestCapture,
    guidance,
    pendingAction,
    actionResult,
    isBusy,
    error,
    refreshSources,
    setSelectedSourceId,
    setIncludeAccessibility,
    setDurationMinutes,
    setIntervalSeconds,
    captureOnce,
    startSession,
    pauseSession,
    resumeSession,
    stopSession,
    captureSessionFrame,
    analyzeCurrentCapture,
    setPendingAction,
    executePendingAction,
    clearError,
  } = useComputerStore();

  const { selectedProviderId, selectedModelId } = useChatStore();
  const [question, setQuestion] = useState('');

  useEffect(() => {
    void refreshSources();
  }, [refreshSources]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latestCapture || isBusy) return;
    await analyzeCurrentCapture(question, {
      providerId: selectedProviderId,
      model: selectedModelId,
    });
  };

  return (
    <div className="computer-view">
      <div className="tasks-header">
        <div>
          <h2>{t('computer.title')}</h2>
          <p className="api-key-desc">{t('computer.subtitle')}</p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void refreshSources()}
          disabled={isBusy}
        >
          {t('computer.refreshSources')}
        </button>
      </div>

      {error && (
        <div className="chat-error" role="alert">
          <span>⚠️ {error}</span>
          <button type="button" className="chat-error-dismiss" onClick={clearError}>
            {t('chat.dismissError')}
          </button>
        </div>
      )}

      <div className="computer-content">
        {/* Source Selection & Session Controls */}
        <div className="settings-info-card">
          <p className="api-key-desc">{t('computer.selectSourcePrompt')}</p>

          <div className="capture-sources-grid">
            {sources.map((src) => {
              const active = selectedSourceId === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  className={`source-card ${active ? 'source-card-active' : ''}`}
                  onClick={() => setSelectedSourceId(src.id)}
                  disabled={session.active}
                >
                  <img
                    src={src.thumbnailDataUrl}
                    alt={src.name}
                    className="source-thumb"
                  />
                  <div className="source-meta">
                    <span className="cap-badge">
                      {src.type === 'screen' ? t('computer.screenType') : t('computer.windowType')}
                    </span>
                    <span className="source-name" title={src.name}>
                      {src.name}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <label className="toggle-row">
            <span>{t('computer.includeUiaLabel')}</span>
            <input
              type="checkbox"
              checked={includeAccessibility}
              disabled={session.active}
              onChange={(e) => setIncludeAccessibility(e.target.checked)}
            />
          </label>

          {sources.find((s) => s.id === selectedSourceId)?.type === 'screen' && (
            <div className="settings-feedback" role="note">
              {t('computer.fullScreenWarning')}
            </div>
          )}

          <div className="computer-controls-row">
            {!session.active ? (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void captureOnce()}
                  disabled={!selectedSourceId || isBusy}
                >
                  {t('computer.captureOnceBtn')}
                </button>

                <div className="duration-picker">
                  <span className="chat-model-label">{t('computer.durationLabel')}</span>
                  <Select
                    className="chat-model-select"
                    ariaLabel={t('computer.durationLabel')}
                    value={String(durationMinutes)}
                    onChange={(v) => setDurationMinutes(Number(v))}
                    minMenuWidth={136}
                    options={[
                      { value: '5', label: `5 ${t('computer.minutesUnit')}` },
                      { value: '10', label: `10 ${t('computer.minutesUnit')}` },
                      { value: '15', label: `15 ${t('computer.minutesUnit')}` },
                    ]}
                  />
                </div>

                <div className="duration-picker">
                  <span className="chat-model-label">{t('computer.intervalLabel')}</span>
                  <Select
                    className="chat-model-select"
                    ariaLabel={t('computer.intervalLabel')}
                    value={String(intervalSeconds)}
                    onChange={(v) => setIntervalSeconds(Number(v))}
                    minMenuWidth={168}
                    options={[
                      { value: '0', label: t('computer.intervalManual') },
                      { value: '15', label: t('computer.intervalEvery', { sec: 15 }) },
                      { value: '30', label: t('computer.intervalEvery', { sec: 30 }) },
                      { value: '60', label: t('computer.intervalEvery', { sec: 60 }) },
                    ]}
                  />
                </div>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void startSession()}
                  disabled={!selectedSourceId || isBusy}
                >
                  {t('computer.startSessionBtn')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void captureSessionFrame()}
                  disabled={session.paused || isBusy}
                >
                  {t('computer.captureFrameBtn')}
                </button>
                {session.paused ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void resumeSession()}
                  >
                    {t('computer.resumeBtn')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void pauseSession()}
                  >
                    {t('computer.pauseBtn')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => void stopSession()}
                >
                  {t('computer.stopBtn')}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Exact Visual Preview & Guidance */}
        {!latestCapture ? (
          <div className="settings-info-card">
            <p className="api-key-desc">{t('computer.noPreview')}</p>
          </div>
        ) : (
          <div className="computer-workspace">
            {/* Screenshot & Redacted UIA */}
            <div className="settings-info-card">
              <div className="approval-header">
                <strong>{t('computer.previewTitle')}</strong>
                <span className="sidebar-conv-time" dir="ltr">
                  {latestCapture.sourceName} ({latestCapture.width}×{latestCapture.height})
                </span>
              </div>

              {(latestCapture.redactedPasswordFieldsCount ?? 0) > 0 && (
                <div className="settings-feedback settings-feedback-ok">
                  {t('computer.redactedBadge', {
                    count: latestCapture.redactedPasswordFieldsCount,
                  })}
                </div>
              )}

              <img
                src={latestCapture.imageDataUrl}
                alt={latestCapture.sourceName}
                className="captured-preview-img"
              />

              {/* Quick safe focus action + detected UIA buttons */}
              <div className="api-key-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    setPendingAction({
                      id: crypto.randomUUID(),
                      kind: 'focus_window',
                      riskLevel: 'low',
                      targetSourceId: latestCapture.sourceId,
                      targetWindowName: latestCapture.sourceName,
                      reason: t('computer.proposeFocusBtn'),
                      preview: `FOCUS WINDOW: "${latestCapture.sourceName}"`,
                    })
                  }
                >
                  {t('computer.proposeFocusBtn')}
                </button>
              </div>

              {latestCapture.accessibilityElements && latestCapture.accessibilityElements.length > 0 && (
                <details className="uia-details">
                  <summary>
                    {t('computer.uiaTitle', {
                      count: latestCapture.accessibilityElements.length,
                    })}
                  </summary>
                  <div className="uia-list">
                    {latestCapture.accessibilityElements.map((el) => (
                      <div key={el.id} className="uia-row">
                        <span dir="ltr">
                          <code className="cap-badge">{el.controlType}</code> {el.name}
                        </span>
                        {!el.isPassword && el.isEnabled && el.bounds.width > 0 && (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() =>
                              setPendingAction({
                                id: crypto.randomUUID(),
                                kind: 'click_element',
                                riskLevel: 'medium',
                                targetSourceId: latestCapture.sourceId,
                                targetWindowName: latestCapture.sourceName,
                                elementName: el.name,
                                elementBounds: el.bounds,
                                isPasswordTarget: el.isPassword,
                                reason: `Click UI element "${el.name}"`,
                                preview: `CLICK "${el.name}" (${el.controlType}) at (${el.bounds.x}, ${el.bounds.y})`,
                              })
                            }
                          >
                            {t('computer.proposeClickBtn')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>

            {/* Guidance & Action Confirmation */}
            <div className="settings-info-card">
              <form className="tasks-launcher" onSubmit={(e) => void handleAnalyze(e)}>
                <input
                  type="text"
                  className="api-key-input"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={t('computer.questionPlaceholder')}
                  disabled={isBusy}
                />
                <button type="submit" className="btn-primary" disabled={isBusy}>
                  {isBusy ? t('computer.analyzing') : t('computer.analyzeBtn')}
                </button>
              </form>

              {guidance && (
                <div className="guidance-box">
                  <h4>{t('computer.guidanceTitle')}</h4>
                  <p>{guidance.summary}</p>

                  {guidance.warnings.length > 0 && (
                    <div className="guidance-warnings">
                      <strong>{t('computer.warningsTitle')}</strong>
                      <ul>
                        {guidance.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {guidance.steps.length > 0 && (
                    <div className="guidance-steps">
                      <strong>{t('computer.stepsTitle')}</strong>
                      <ol>
                        {guidance.steps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {pendingAction && (
                <div className="approval-card">
                  <div className="approval-header">
                    <strong>⚠️ {t('computer.proposedActionTitle')}</strong>
                    <span className={`risk-badge risk-${pendingAction.riskLevel}`}>
                      {t(`tasks.risk.${pendingAction.riskLevel}`)}
                    </span>
                  </div>
                  {pendingAction.riskLevel === 'high' && (
                    <p className="guidance-warnings">{t('computer.highRiskWarningNote')}</p>
                  )}
                  <p className="approval-summary">{pendingAction.reason}</p>
                  <pre className="approval-preview" dir="ltr">
                    {pendingAction.preview}
                  </pre>
                  <div className="api-key-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={isBusy}
                      onClick={() => void executePendingAction()}
                    >
                      {t('computer.approveActionBtn')}
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      disabled={isBusy}
                      onClick={() => setPendingAction(null)}
                    >
                      {t('computer.rejectActionBtn')}
                    </button>
                  </div>
                </div>
              )}

              {actionResult && (
                <div
                  className={`settings-feedback ${
                    actionResult.ok && actionResult.verified
                      ? 'settings-feedback-ok'
                      : 'settings-feedback-err'
                  }`}
                >
                  <div>
                    {actionResult.ok && actionResult.verified
                      ? `${t('computer.actionVerified')} (${actionResult.message})`
                      : `${t('computer.actionUnverified')} ${actionResult.message}`}
                  </div>
                  {actionResult.verification && (
                    <div className="sidebar-conv-time" dir="ltr">
                      confidence={actionResult.verification.confidence}
                      {actionResult.verification.checks.windowFocusMatched !== null &&
                        ` · focusMatch=${actionResult.verification.checks.windowFocusMatched}`}
                      {actionResult.verification.checks.uiaTreeDeltaDetected !== null &&
                        ` · uiaDelta=${actionResult.verification.checks.uiaTreeDeltaDetected}`}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
