/**
 * Inline Chat Screen Context & Observation Strip — Displays attached one-time snapshots,
 * active observation status (source, duration, last update), Pause/Resume/Stop controls,
 * UI Automation transparency/redaction badges, quick questions, and explicit action approval
 * directly inside the Chat workspace.
 *
 * @module renderer/components/chat/ChatScreenBar
 */

import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Monitor,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '../../stores/chat-store';
import { useComputerStore } from '../../stores/computer-store';

interface ChatScreenBarProps {
  onQuickAsk: (question: string) => void;
  onOpenDrawer: () => void;
}

function formatClockTime(ts?: number, locale = 'ar-SA'): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRemaining(expiresAt?: number, now = Date.now()): string {
  if (!expiresAt) return '';
  const sec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ChatScreenBar({ onQuickAsk, onOpenDrawer }: ChatScreenBarProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'ar-SA';
  const [now, setNow] = useState(() => Date.now());

  const {
    session,
    latestCapture,
    attachedToChat,
    pendingAction,
    actionResult,
    isBusy,
    error,
    pauseSession,
    resumeSession,
    stopSession,
    captureSessionFrame,
    detachFromChat,
    analyzeCurrentCapture,
    setPendingAction,
    executePendingAction,
    clearError,
  } = useComputerStore();

  const { selectedProviderId, selectedModelId, isStreaming } = useChatStore();

  useEffect(() => {
    if (!session.active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session.active]);

  const showBar = Boolean(
    session.active || (attachedToChat && latestCapture) || pendingAction || actionResult || error
  );
  if (!showBar) return null;

  const lastUpdateAt = session.active
    ? session.lastCaptureAt ?? latestCapture?.capturedAt
    : latestCapture?.capturedAt;

  return (
    <div className="chat-screen-strip" role="region" aria-label={t('computer.title')}>
      {error && (
        <div className="chat-error" role="alert">
          <span>⚠️ {error}</span>
          <button type="button" className="chat-error-dismiss" onClick={clearError}>
            {t('chat.dismissError')}
          </button>
        </div>
      )}
      {(session.active || (attachedToChat && latestCapture)) && (
        <div className="chat-screen-card">
          <div className="chat-screen-main">
            {latestCapture?.imageDataUrl ? (
              <button
                type="button"
                className="chat-screen-thumb-btn"
                onClick={onOpenDrawer}
                title={t('computer.openWorkspaceAction')}
              >
                <img
                  src={latestCapture.imageDataUrl}
                  alt={latestCapture.sourceName}
                  className="chat-screen-thumb"
                />
              </button>
            ) : (
              <div className="chat-screen-icon-box" aria-hidden="true">
                <Monitor size={18} />
              </div>
            )}

            <div className="chat-screen-meta">
              <div className="chat-screen-title-row">
                <span
                  className={`cap-badge ${
                    session.active
                      ? session.paused
                        ? 'screen-status-paused'
                        : 'screen-status-live'
                      : ''
                  }`}
                >
                  {session.active ? (
                    session.paused ? (
                      <>
                        <Pause size={11} aria-hidden="true" /> {t('computer.sessionPausedBadge')}
                      </>
                    ) : (
                      <>
                        <Radio size={11} aria-hidden="true" /> {t('computer.sessionAttachedBadge')}
                      </>
                    )
                  ) : (
                    <>
                      <Camera size={11} aria-hidden="true" /> {t('computer.oneTimeAttachedBadge')}
                    </>
                  )}
                </span>

                <strong className="chat-screen-source-name">
                  {latestCapture?.sourceName ?? session.sourceName}
                </strong>

                {latestCapture && (
                  <span className="sidebar-conv-time" dir="ltr">
                    {latestCapture.width}×{latestCapture.height}
                  </span>
                )}
              </div>

              <div className="chat-screen-details-row">
                <span className="sidebar-conv-time">
                  {t('computer.lastUpdateLabel')}: {formatClockTime(lastUpdateAt, locale)}
                </span>

                {session.active && session.expiresAt && (
                  <span className="cap-badge" dir="ltr">
                    {t('computer.bannerRemaining')}: {formatRemaining(session.expiresAt, now)}
                  </span>
                )}

                {latestCapture && (latestCapture.redactedPasswordFieldsCount ?? 0) > 0 && (
                  <span className="cap-badge">
                    {t('computer.redactedBadge', {
                      count: latestCapture.redactedPasswordFieldsCount,
                    })}
                  </span>
                )}

                {latestCapture && latestCapture.uiaAvailable === false && (
                  <span className="sidebar-conv-time">{t('computer.uiaUnavailableNote')}</span>
                )}
              </div>

              {latestCapture && !(session.active && session.paused) && (
                <div className="chat-screen-quick-asks">
                  <button
                    type="button"
                    className="cap-badge chat-screen-chip-btn"
                    disabled={isStreaming}
                    onClick={() => onQuickAsk(t('computer.quickExplainButton'))}
                  >
                    {t('computer.quickExplainButton')}
                  </button>
                  <button
                    type="button"
                    className="cap-badge chat-screen-chip-btn"
                    disabled={isStreaming}
                    onClick={() => onQuickAsk(t('computer.quickWhichOption'))}
                  >
                    {t('computer.quickWhichOption')}
                  </button>
                  <button
                    type="button"
                    className="cap-badge chat-screen-chip-btn"
                    disabled={isBusy}
                    onClick={() =>
                      void analyzeCurrentCapture(t('computer.quickExplainButton'), {
                        providerId: selectedProviderId,
                        model: selectedModelId,
                      })
                    }
                  >
                    <Sparkles size={11} aria-hidden="true" /> {t('computer.analyzeBtn')}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="chat-screen-actions">
            {session.active ? (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={session.paused || isBusy}
                  onClick={() => void captureSessionFrame()}
                  title={t('computer.captureFrameBtn')}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                </button>
                {session.paused ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void resumeSession()}
                  >
                    <Play size={13} aria-hidden="true" />
                    <span>{t('computer.resumeBtn')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void pauseSession()}
                  >
                    <Pause size={13} aria-hidden="true" />
                    <span>{t('computer.pauseBtn')}</span>
                  </button>
                )}
                <button type="button" className="btn-danger" onClick={() => void stopSession()}>
                  <Square size={12} aria-hidden="true" />
                  <span>{t('computer.stopBtn')}</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn-secondary" onClick={onOpenDrawer}>
                  <Monitor size={13} aria-hidden="true" />
                  <span>{t('computer.openWorkspaceAction')}</span>
                </button>
                <button
                  type="button"
                  className="chat-error-dismiss"
                  onClick={() => void detachFromChat()}
                  aria-label={t('computer.detachScreenBtn')}
                  title={t('computer.detachScreenBtn')}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {pendingAction && (
        <div className="approval-card" role="alertdialog" aria-label={t('computer.proposedActionTitle')}>
          <div className="approval-header">
            <strong>
              <ShieldAlert size={14} aria-hidden="true" /> {t('computer.proposedActionTitle')}
            </strong>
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
              <Check size={13} aria-hidden="true" />
              <span>{t('computer.approveActionBtn')}</span>
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={isBusy}
              onClick={() => setPendingAction(null)}
            >
              {t('computer.rejectActionBtn')}
            </button>
            {session.active && (
              <button type="button" className="btn-secondary" onClick={() => void stopSession()}>
                {t('computer.stopBtn')}
              </button>
            )}
          </div>
        </div>
      )}

      {actionResult && (
        <div
          className={`settings-feedback ${
            actionResult.ok && actionResult.verified ? 'settings-feedback-ok' : 'settings-feedback-err'
          }`}
        >
          {actionResult.ok && actionResult.verified
            ? `${t('computer.actionVerified')} (${actionResult.message})`
            : `${t('computer.actionUnverified')} ${actionResult.message}`}
        </div>
      )}
    </div>
  );
}
