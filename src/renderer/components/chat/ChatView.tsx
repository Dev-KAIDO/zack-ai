/**
 * Chat View — Real AI streaming chat interface connected to Zustand + Dexie.
 *
 * Supports:
 *  - Streaming responses with incremental rendering and cancellation
 *  - Manual model selection across configured providers
 *  - Honest offline and unconfigured-provider indicators
 *  - Error recovery without losing user input
 *
 * @module renderer/components/chat/ChatView
 */

import React, { useEffect, useRef, useState } from 'react';
import { useChatStore } from '../../stores/chat-store';

interface ChatViewProps {
  onOpenSettings: () => void;
}

export default function ChatView({ onOpenSettings }: ChatViewProps) {
  const {
    messages,
    isStreaming,
    streamingText,
    error,
    hasConfiguredProvider,
    isOnline,
    providers,
    selectedProviderId,
    selectedModelId,
    lastUsage,
    sendMessage,
    cancelStream,
    clearError,
    setSelectedModel,
  } = useChatStore();

  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, isStreaming]);

  const activeProvider = providers.find((p) => p.id === selectedProviderId) ?? providers[0];
  const availableModels = activeProvider?.models ?? [];

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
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

  return (
    <div className="chat-view">
      {/* Top status & model bar */}
      <div className="chat-topbar">
        <div className="chat-model-picker">
          <label htmlFor="model-select" className="chat-model-label">
            النموذج:
          </label>
          <select
            id="model-select"
            className="chat-model-select"
            value={selectedModelId}
            disabled={isStreaming || availableModels.length === 0}
            onChange={(e) => setSelectedModel(selectedProviderId, e.target.value)}
          >
            {availableModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
        </div>

        <div className="chat-status-badges">
          {!isOnline && (
            <span className="status-badge status-badge-offline">
              غير متصل بالإنترنت (الوضع المحلي)
            </span>
          )}
          {isOnline && !hasConfiguredProvider && (
            <button
              type="button"
              className="status-badge status-badge-warn"
              onClick={onOpenSettings}
            >
              ⚠️ أضف مفتاح API للبدء
            </button>
          )}
          {isOnline && hasConfiguredProvider && (
            <span className="status-badge status-badge-ok">جاهز للمحادثة 🪐</span>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div className="chat-messages">
        {messages.length === 0 && !isStreaming && (
          <div className="chat-welcome">
            <div className="chat-welcome-emoji">🪐</div>
            <h2>مرحبًا! أنا Zack</h2>
            <p>مساعدك الذكي على سطح المكتب. كيف أقدر أساعدك اليوم؟</p>

            {!isOnline && (
              <div className="welcome-notice welcome-notice-offline">
                أنت غير متصل بالإنترنت حالياً. يمكنك تصفح محادثاتك المحفوظة في الشريط الجانبي،
                وتحتاج لاتصال بالإنترنت لاستخدام النماذج السحابية.
              </div>
            )}

            {isOnline && !hasConfiguredProvider && (
              <div className="welcome-notice">
                <p>للبدء بالتحدث مع Zack، أضف مفتاح Google Gemini API من الإعدادات.</p>
                <button type="button" className="btn-primary" onClick={onOpenSettings}>
                  🔑 فتح إعدادات مفتاح API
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
            {msg.role === 'assistant' && <span className="chat-avatar">🪐</span>}
            <div className="chat-bubble-content">
              <p>{msg.content}</p>
              <span className="chat-timestamp">
                {new Date(msg.timestamp).toLocaleTimeString('ar-SA', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          </div>
        ))}

        {/* Streaming message or typing dots */}
        {isStreaming && (
          <div className="chat-bubble chat-bubble-assistant">
            <span className="chat-avatar">🪐</span>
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

        {/* Inline error alert */}
        {error && (
          <div className="chat-error" role="alert">
            <span>⚠️ {error}</span>
            <button type="button" className="chat-error-dismiss" onClick={clearError}>
              إغلاق
            </button>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <div className="chat-input-bar">
        {lastUsage && !isStreaming && (
          <div className="chat-usage-hint">
            آخر رد: {lastUsage.inputTokens} إدخال · {lastUsage.outputTokens} إخراج (الإجمالي {lastUsage.totalTokens} رمز)
          </div>
        )}
        <div className="chat-input-wrapper">
          <textarea
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              !isOnline
                ? 'غير متصل بالإنترنت — النماذج السحابية غير متاحة حالياً'
                : !hasConfiguredProvider
                  ? 'أضف مفتاح API من الإعدادات أولاً...'
                  : 'اكتب رسالتك هنا...'
            }
            rows={1}
            disabled={isStreaming}
          />
          {isStreaming ? (
            <button
              type="button"
              className="chat-cancel-btn"
              onClick={cancelStream}
              aria-label="إيقاف الرد"
              title="إيقاف التوليد"
            >
              ■
            </button>
          ) : (
            <button
              type="button"
              className="chat-send-btn"
              onClick={() => void handleSend()}
              disabled={!input.trim()}
              aria-label="إرسال"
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
