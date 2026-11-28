/**
 * Chat View — Real AI streaming chat interface connected to Zustand + Dexie,
 * with quick companion controls, Voice STT/TTS + Barge-in, and AR/EN i18n.
 *
 * @module renderer/components/chat/ChatView
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCharacterProfile } from '../../../shared/characters/catalog';
import type { InteractionMode } from '../../../shared/types';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

interface ChatViewProps {
  onOpenSettings: () => void;
}

const MODES: InteractionMode[] = ['normal', 'focus', 'playful', 'quiet', 'hidden'];

export default function ChatView({ onOpenSettings }: ChatViewProps) {
  const { t, i18n } = useTranslation();
  const {
    messages,
    isStreaming,
    streamingText,
    error,
    hasConfiguredProvider,
    hasLocalProvider,
    isOnline,
    providers,
    routingMode,
    selectedProviderId,
    selectedModelId,
    lastUsage,
    lastRoute,
    petSettings,
    sendMessage,
    cancelStream,
    clearError,
    setSelectedModel,
    setAutoRoutingMode,
    updatePetSettings,
  } = useChatStore();

  const {
    settings: voiceSettings,
    isRecording,
    isTranscribing,
    isSpeaking,
    micLevel,
    error: voiceError,
    startRecording,
    stopRecordingAndTranscribe,
    speakText,
    stopSpeaking,
    clearError: clearVoiceError,
  } = useVoiceStore();

  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, isStreaming]);

  const selectValue =
    routingMode === 'auto' ? 'auto' : `${selectedProviderId}::${selectedModelId}`;
  const modelOptions = providers.flatMap((p) =>
    p.models.map((m) => ({
      key: `${p.id}::${m.id}`,
      providerId: p.id,
      providerName: i18n.language === 'en' ? p.name : p.nameAr,
      modelId: m.id,
      modelName: m.name,
      configured: p.isConfigured,
    }))
  );
  const locale = i18n.language === 'en' ? 'en-US' : 'ar-SA';
  const langHint = i18n.language === 'en' ? 'en' : 'ar';
  const activeChar = getCharacterProfile(petSettings.activeCharacterId);
  const activeCharName = i18n.language === 'en' ? activeChar.nameEn : activeChar.nameAr;

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
    if (isSpeaking && voiceSettings.bargeIn) {
      stopSpeaking();
    }
    const started = await sendMessage(text);
    if (started) {
      setInput('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const finishVoiceAndSend = async () => {
    const transcript = await stopRecordingAndTranscribe(langHint);
    if (!transcript) return;
    if (!input.trim()) {
      const started = await sendMessage(transcript);
      if (!started) {
        setInput(transcript);
      }
    } else {
      setInput((prev) => `${prev.trim()} ${transcript}`.trim());
    }
  };

  const handleMicToggle = () => {
    if (isRecording) {
      void finishVoiceAndSend();
    } else {
      void startRecording();
    }
  };

  return (
    <div className="chat-view">
      {/* Top status, model picker & quick companion controls */}
      <div className="chat-topbar">
        <div className="chat-topbar-left">
          <div className="chat-model-picker">
            <label htmlFor="model-select" className="chat-model-label">
              {t('chat.modelLabel')}
            </label>
            <select
              id="model-select"
              className="chat-model-select"
              value={selectValue}
              disabled={isStreaming}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'auto') {
                  void setAutoRoutingMode();
                } else {
                  const [pid, ...rest] = val.split('::');
                  setSelectedModel(pid, rest.join('::'));
                }
              }}
            >
              <option value="auto">{t('chat.autoRouteOption')}</option>
              {modelOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.providerName} — {opt.modelName}
                  {opt.configured ? '' : ' (!)'}
                </option>
              ))}
            </select>
          </div>

          <div className="chat-companion-controls">
            <select
              aria-label={t('companion.modeLabel')}
              className="chat-mode-select"
              value={petSettings.mode}
              onChange={(e) =>
                void updatePetSettings({ mode: e.target.value as InteractionMode })
              }
            >
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`companion.modes.${m}`)}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`pet-quick-btn ${petSettings.muted ? 'pet-quick-btn-muted' : ''}`}
              onClick={() => void updatePetSettings({ muted: !petSettings.muted })}
              title={petSettings.muted ? t('companion.quickUnmute') : t('companion.quickMute')}
              aria-label={
                petSettings.muted ? t('companion.quickUnmute') : t('companion.quickMute')
              }
            >
              {petSettings.muted ? '🔇' : '💬'}
            </button>

            <button
              type="button"
              className={`pet-quick-btn ${!petSettings.visible ? 'pet-quick-btn-off' : ''}`}
              onClick={() => void updatePetSettings({ visible: !petSettings.visible })}
              title={petSettings.visible ? t('companion.quickHide') : t('companion.quickShow')}
              aria-label={
                petSettings.visible ? t('companion.quickHide') : t('companion.quickShow')
              }
            >
              {petSettings.visible ? '🪐' : '👁️'}
            </button>

            {isSpeaking && (
              <button
                type="button"
                className="btn-danger"
                onClick={stopSpeaking}
                title={t('voice.stopSpeakingBtn')}
              >
                {t('voice.stopSpeakingBtn')}
              </button>
            )}
          </div>
        </div>

        <div className="chat-status-badges">
          {!isOnline && !hasLocalProvider && (
            <span className="status-badge status-badge-offline">{t('chat.offlineBadge')}</span>
          )}
          {!isOnline && hasLocalProvider && (
            <span className="status-badge status-badge-ok">{t('chat.offlineLocalReadyBadge')}</span>
          )}
          {isOnline && !hasConfiguredProvider && (
            <button
              type="button"
              className="status-badge status-badge-warn"
              onClick={onOpenSettings}
            >
              {t('chat.addKeyBadge')}
            </button>
          )}
          {isOnline && hasConfiguredProvider && (
            <span className="status-badge status-badge-ok">{t('chat.readyBadge')}</span>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div className="chat-messages">
        {messages.length === 0 && !isStreaming && (
          <div className="chat-welcome">
            <div className="chat-welcome-emoji">{activeChar.emoji}</div>
            <h2>{activeCharName}</h2>
            <p>{i18n.language === 'en' ? activeChar.taglineEn : activeChar.taglineAr}</p>

            {!isOnline && (
              <div className="welcome-notice welcome-notice-offline">
                {t('chat.offlineNotice')}
              </div>
            )}

            {isOnline && !hasConfiguredProvider && (
              <div className="welcome-notice">
                <p>{t('chat.missingKeyNotice')}</p>
                <button type="button" className="btn-primary" onClick={onOpenSettings}>
                  {t('chat.openApiSettings')}
                </button>
              </div>
            )}
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`chat-bubble ${msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}
          >
            {msg.role === 'assistant' && <span className="chat-avatar">{activeChar.emoji}</span>}
            <div className="chat-bubble-content">
              <p>{msg.content}</p>
              <div className="chat-bubble-footer">
                <span className="chat-timestamp">
                  {new Date(msg.timestamp).toLocaleTimeString(locale, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                {msg.role === 'assistant' && (
                  <button
                    type="button"
                    className="speak-msg-btn"
                    onClick={() => (isSpeaking ? stopSpeaking() : void speakText(msg.content))}
                    title={isSpeaking ? t('voice.stopSpeakingBtn') : t('voice.readAloud')}
                    aria-label={t('voice.readAloud')}
                  >
                    {isSpeaking ? '⏹️' : '🔊'}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}

        {isStreaming && (
          <div className="chat-bubble chat-bubble-assistant">
            <span className="chat-avatar">{activeChar.emoji}</span>
            <div className="chat-bubble-content">
              {streamingText ? (
                <p className="chat-streaming-text">
                  {streamingText}
                  <span className="streaming-cursor" aria-hidden="true" />
                </p>
              ) : (
                <div className="chat-typing">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </div>
              )}
            </div>
          </div>
        )}

        {(error || voiceError) && (
          <div className="chat-error" role="alert">
            <span>⚠️ {error || voiceError}</span>
            <button
              type="button"
              className="chat-error-dismiss"
              onClick={() => {
                clearError();
                clearVoiceError();
              }}
            >
              {t('chat.dismissError')}
            </button>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <div className="chat-input-bar">
        {(isRecording || isTranscribing) && (
          <div className="voice-recording-bar">
            <span>{isTranscribing ? t('voice.transcribing') : t('voice.micRecording')}</span>
            {isRecording && (
              <div className="mic-meter" aria-hidden="true">
                <div
                  className="mic-meter-fill"
                  style={{ width: `${Math.round(Math.min(1, micLevel) * 100)}%` }}
                />
              </div>
            )}
            {isRecording && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => void finishVoiceAndSend()}
              >
                {t('voice.stopMicBtn')}
              </button>
            )}
          </div>
        )}

        {(lastUsage || lastRoute) && !isStreaming && (
          <div className="chat-usage-hint">
            {lastRoute && (
              <span>
                {t('chat.routeHint', {
                  provider: lastRoute.providerId,
                  model: lastRoute.modelId,
                  reason: lastRoute.reason,
                })}
                {lastUsage ? ' · ' : ''}
              </span>
            )}
            {lastUsage &&
              t('chat.usageHint', {
                input: lastUsage.inputTokens,
                output: lastUsage.outputTokens,
                total: lastUsage.totalTokens,
              })}
          </div>
        )}

        <div className="chat-input-wrapper">
          {voiceSettings.pushToTalk ? (
            <button
              type="button"
              className={`chat-mic-btn ${isRecording ? 'chat-mic-btn-active' : ''}`}
              disabled={isStreaming || isTranscribing}
              onPointerDown={() => void startRecording()}
              onPointerUp={() => void finishVoiceAndSend()}
              onPointerCancel={() => void finishVoiceAndSend()}
              title={t('voice.micHoldPtt')}
              aria-label={t('voice.micHoldPtt')}
            >
              🎙️
            </button>
          ) : (
            <button
              type="button"
              className={`chat-mic-btn ${isRecording ? 'chat-mic-btn-active' : ''}`}
              disabled={isStreaming || isTranscribing}
              onClick={handleMicToggle}
              title={isRecording ? t('voice.stopMicBtn') : t('voice.micStart')}
              aria-label={isRecording ? t('voice.stopMicBtn') : t('voice.micStart')}
            >
              {isRecording ? '⏹️' : '🎙️'}
            </button>
          )}

          <textarea
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              !isOnline
                ? t('chat.placeholderOffline')
                : !hasConfiguredProvider
                  ? t('chat.placeholderNoKey')
                  : t('chat.placeholderReady')
            }
            rows={1}
            disabled={isStreaming}
          />
          {isStreaming ? (
            <button
              type="button"
              className="chat-cancel-btn"
              onClick={cancelStream}
              aria-label={t('chat.stopStream')}
              title={t('chat.stopStream')}
            >
              ■
            </button>
          ) : (
            <button
              type="button"
              className="chat-send-btn"
              onClick={() => void handleSend()}
              disabled={!input.trim()}
              aria-label={t('chat.send')}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
