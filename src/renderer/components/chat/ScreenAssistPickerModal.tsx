/**
 * Inline Chat Screen Source Picker Modal — Reached directly from Chat Composer Tools
 * to choose an active window or display for either one-time inspection or a bounded,
 * visible temporary observation session. Never captures automatically.
 *
 * @module renderer/components/chat/ScreenAssistPickerModal
 */

import React, { useEffect, useState } from 'react';
import { Camera, Monitor, Radio, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useComputerStore } from '../../stores/computer-store';
import { Dialog, Select } from '../ui';

interface ScreenAssistPickerModalProps {
  onOpenFullWorkspace: () => void;
}

export default function ScreenAssistPickerModal({
  onOpenFullWorkspace,
}: ScreenAssistPickerModalProps) {
  const { t } = useTranslation();
  const {
    pickerOpen,
    pickerIntent,
    sources,
    selectedSourceId,
    includeAccessibility,
    durationMinutes,
    intervalSeconds,
    session,
    isBusy,
    error,
    closePicker,
    refreshSources,
    setSelectedSourceId,
    setIncludeAccessibility,
    setDurationMinutes,
    setIntervalSeconds,
    captureOnce,
    startSession,
    clearError,
  } = useComputerStore();

  const [mode, setMode] = useState<'inspect_once' | 'session'>(pickerIntent);

  useEffect(() => {
    if (pickerOpen) {
      setMode(pickerIntent);
    }
  }, [pickerOpen, pickerIntent]);

  const selectedSource = sources.find((s) => s.id === selectedSourceId);
  const title = mode === 'session' ? t('computer.pickerTitleSession') : t('computer.pickerTitleOnce');

  const handleConfirm = async () => {
    if (!selectedSourceId || isBusy) return;
    const ok = mode === 'session' ? await startSession() : await captureOnce();
    if (ok) {
      closePicker();
    }
  };

  return (
    <Dialog
      open={pickerOpen}
      onClose={closePicker}
      title={title}
      subtitle={t('computer.pickerSubtitle')}
      closeLabel={t('chat.dismissError')}
      maxWidth={680}
      footer={
        <div className="screen-picker-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              closePicker();
              onOpenFullWorkspace();
            }}
          >
            <Monitor size={14} aria-hidden="true" />
            <span>{t('computer.openWorkspaceAction')}</span>
          </button>

          <div className="screen-picker-footer-actions">
            <button type="button" className="btn-secondary" onClick={closePicker}>
              {t('chat.cancelEdit')}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!selectedSourceId || isBusy || (mode === 'session' && session.active)}
              onClick={() => void handleConfirm()}
            >
              {mode === 'session' ? (
                <Radio size={14} aria-hidden="true" />
              ) : (
                <Camera size={14} aria-hidden="true" />
              )}
              <span>
                {mode === 'session'
                  ? t('computer.startSessionAndAttachBtn')
                  : t('computer.captureAndAttachBtn')}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <div className="screen-picker-body">
        <div className="screen-picker-toolbar">
          <div className="screen-picker-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'inspect_once'}
              className={`screen-mode-tab ${mode === 'inspect_once' ? 'screen-mode-tab-active' : ''}`}
              onClick={() => setMode('inspect_once')}
            >
              <Camera size={13} aria-hidden="true" />
              <span>{t('computer.modeTabOnce')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'session'}
              className={`screen-mode-tab ${mode === 'session' ? 'screen-mode-tab-active' : ''}`}
              onClick={() => setMode('session')}
            >
              <Radio size={13} aria-hidden="true" />
              <span>{t('computer.modeTabSession')}</span>
            </button>
          </div>

          <button
            type="button"
            className="btn-secondary"
            disabled={isBusy}
            onClick={() => void refreshSources()}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>{t('computer.refreshSources')}</span>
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

        {sources.length === 0 ? (
          <div className="settings-feedback" role="note">
            {t('computer.noSourcesFound')}
          </div>
        ) : (
          <div className="capture-sources-grid">
            {sources.map((src) => {
              const active = selectedSourceId === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  className={`source-card ${active ? 'source-card-active' : ''}`}
                  onClick={() => setSelectedSourceId(src.id)}
                >
                  <img src={src.thumbnailDataUrl} alt={src.name} className="source-thumb" />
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
        )}

        {selectedSource?.type === 'screen' && (
          <div className="settings-feedback" role="note">
            {t('computer.fullScreenWarning')}
          </div>
        )}

        <label className="toggle-row">
          <span>{t('computer.includeUiaLabel')}</span>
          <input
            type="checkbox"
            checked={includeAccessibility}
            onChange={(e) => setIncludeAccessibility(e.target.checked)}
          />
        </label>

        {mode === 'session' && (
          <div className="computer-controls-row">
            <div className="duration-picker">
              <span className="chat-model-label">{t('computer.durationLabel')}</span>
              <Select
                className="chat-model-select"
                ariaLabel={t('computer.durationLabel')}
                value={String(durationMinutes)}
                onChange={(v) => setDurationMinutes(Number(v))}
                minMenuWidth={136}
                options={[
                  { value: '1', label: `1 ${t('computer.minutesUnit')}` },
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
          </div>
        )}
      </div>
    </Dialog>
  );
}
