/**
 * Chat View — Unified conversation hub with multi-format attachments,
 * drag & drop, clipboard image paste, voice input/TTS, contextual tools menu,
 * local Knowledge RAG citations, and opt-in Memory suggestions (Phase 2).
 *
 * @module renderer/components/chat/ChatView
 */

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Brain,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  EyeOff,
  FileText,
  Globe,
  Image as ImageIcon,
  Info,
  KeyRound,
  Mic,
  Monitor,
  Orbit,
  Paperclip,
  Pencil,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCharacterProfile } from '../../../shared/characters/catalog';
import { formatByteSize } from '../../../shared/files/capability-registry';
import type { CompanionEmotion, InteractionMode } from '../../../shared/types';
import { getCelestialPreviewImageUrl } from '../../celestial/texture-manifest';
import type { SettingsTab } from '../../features/settings/SettingsView';
import { useAgentStore } from '../../stores/agent-store';
import {
  resolveMessageSpeakerAttribution,
  useChatStore,
} from '../../stores/chat-store';
import { buildScreenChatContext, useComputerStore } from '../../stores/computer-store';
import { useDocumentStore, DRAFT_CONV_KEY } from '../../stores/document-store';
import { useVoiceStore } from '../../stores/voice-store';
import ChatAttachmentsBar from './ChatAttachmentsBar';
import ChatScreenBar from './ChatScreenBar';
import MarkdownRenderer from './MarkdownRenderer';
import ModelPicker from './ModelPicker';
import ScreenAssistPickerModal from './ScreenAssistPickerModal';
import { Popover, Select, Tooltip } from '../ui';

const CelestialViewport = React.lazy(() => import('../celestial/CelestialViewport'));

export type WorkspaceDrawer = 'none' | 'tasks' | 'computer' | 'study';

const DISCLOSURE_ACK_KEY = 'zack.cloudDisclosureAck.v1';

interface ChatViewProps {
  onOpenSettings: (tab?: SettingsTab) => void;
  onOpenCast?: () => void;
  activeDrawer: WorkspaceDrawer;
  onToggleDrawer: (drawer: Exclude<WorkspaceDrawer, 'none'>) => void;
}

const CONVERSATION_SCROLL_MEMORY = new Map<string, { scrollTop: number; nearBottom: boolean }>();

const MODES: InteractionMode[] = ['normal', 'focus', 'playful', 'quiet', 'hidden'];

export default function ChatView({
  onOpenSettings,
  onOpenCast,
  activeDrawer,
  onToggleDrawer,
}: ChatViewProps) {
  const { t, i18n } = useTranslation();
  const {
    currentConversationId,
    messages,
    isStreaming,
    streamingText,
    pendingRequestMeta,
    error,
    hasConfiguredProvider,
    hasLocalProvider,
    isOnline,
    providers,
    routingMode,
    routingPolicy,
    selectedProviderId,
    selectedModelId,
    lastUsage,
    lastRoute,
    petSettings,
    knowledgeEnabled,
    webSearchEnabled,
    visionConsentGranted,
    pendingMemoryCandidates,
    sendMessage,
    regenerateResponse,
    editAndResendMessage,
    cancelStream,
    clearError,
    setSelectedModel,
    setAutoRoutingMode,
    updatePetSettings,
    setKnowledgeEnabled,
    setWebSearchEnabled,
    grantVisionConsent,
    approveMemoryCandidate,
    dismissMemoryCandidate,
    composerDraft: input,
    setComposerDraft: setInput,
  } = useChatStore();

  const {
    byConv,
    isParsingFiles,
    attachmentError,
    clearAttachmentError,
    pickAndAttach,
    ingestFiles,
    removeAttachment,
    retryAttachment,
    setActivePdfDocId,
  } = useDocumentStore();

  const pendingApprovalCount = useAgentStore(
    (s) => s.tasks.filter((task) => task.status === 'awaiting_approval').length
  );
  const computerSession = useComputerStore((s) => s.session);
  const computerCapture = useComputerStore((s) => s.latestCapture);
  const attachedToChat = useComputerStore((s) => s.attachedToChat);
  const openScreenPicker = useComputerStore((s) => s.openPicker);
  const closeScreenPicker = useComputerStore((s) => s.closePicker);
  const isScreenActive = computerSession.active;
  const hasAttachedScreen = buildScreenChatContext({
    attachedToChat,
    latestCapture: computerCapture,
    session: computerSession,
  }).attached;

  const [disclosureAck, setDisclosureAck] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISCLOSURE_ACK_KEY) === '1';
    } catch {
      return false;
    }
  });

  const handleDismissDisclosure = () => {
    setDisclosureAck(true);
    try {
      window.localStorage.setItem(DISCLOSURE_ACK_KEY, '1');
    } catch {
      // ignore localStorage restrictions
    }
  };

  const {
    settings: voiceSettings,
    isRecording,
    isTranscribing,
    isSpeaking,
    speakingMessageId,
    speakingAmplitude,
    micLevel,
    error: voiceError,
    startRecording,
    cancelRecording,
    stopRecordingAndTranscribe,
    speakText,
    stopSpeaking,
    clearError: clearVoiceError,
  } = useVoiceStore();

  const [isDragging, setIsDragging] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [formatsModalOpen, setFormatsModalOpen] = useState(false);
  const [stageExpanded, setStageExpanded] = useState(true);
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [editCandText, setEditCandText] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesListRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const toolsBtnRef = useRef<HTMLButtonElement>(null);
  const pttStartedAtRef = useRef<number>(0);
  const dragDepthRef = useRef<number>(0);
  const prevMsgCountRef = useRef<number>(messages.length);
  const restoredForConvRef = useRef<string | null>(null);

  useEffect(() => {
    const convKey = currentConversationId || DRAFT_CONV_KEY;
    const listEl = messagesListRef.current;
    const saved = CONVERSATION_SCROLL_MEMORY.get(convKey);

    if (restoredForConvRef.current !== convKey) {
      restoredForConvRef.current = convKey;
      prevMsgCountRef.current = messages.length;
      if (listEl && saved && !saved.nearBottom) {
        listEl.scrollTop = saved.scrollTop;
        return;
      }
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      return;
    }

    if (messages.length !== prevMsgCountRef.current || isStreaming) {
      prevMsgCountRef.current = messages.length;
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [currentConversationId, messages.length, streamingText, isStreaming]);

  const activeAttachments = useMemo(
    () => byConv[currentConversationId || DRAFT_CONV_KEY] ?? [],
    [byConv, currentConversationId]
  );

  const hasReadyAttachments = activeAttachments.some((a) => a.status === 'ready');
  const hasReadyPdf = activeAttachments.some((a) => a.kind === 'pdf' && a.status === 'ready');
  const hasReadyImages = activeAttachments.some((a) => a.kind === 'image' && a.status === 'ready');
  const needsVisionConsent =
    hasReadyImages && !visionConsentGranted && !routingPolicy?.localOnly;

  const locale = i18n.language === 'en' ? 'en-US' : 'ar-SA';
  const langHint: 'ar' | 'en' = i18n.language === 'en' ? 'en' : 'ar';

  const lastRouteDisplay = useMemo(() => {
    if (!lastRoute) return null;
    const prov = providers.find((p) => p.id === lastRoute.providerId);
    const mod = prov?.models.find((m) => m.id === lastRoute.modelId);
    const providerLabel = prov
      ? langHint === 'en'
        ? prov.name
        : prov.nameAr
      : lastRoute.providerId;
    const modelLabel = lastRoute.modelName || mod?.name || lastRoute.modelId;
    return { providerLabel, modelLabel, reason: lastRoute.reason };
  }, [lastRoute, providers, langHint]);
  const activeChar = getCharacterProfile(petSettings.activeCharacterId);
  const activeCharName = i18n.language === 'en' ? activeChar.nameEn : activeChar.nameAr;
  const activeCharIdentity =
    i18n.language === 'en' ? activeChar.scientificIdentity.en : activeChar.scientificIdentity.ar;
  const streamingChar = getCharacterProfile(pendingRequestMeta?.characterId ?? activeChar.id);
  const streamingCharThumb = getCelestialPreviewImageUrl(streamingChar.visual.textureSet);

  const companionEmotion: CompanionEmotion =
    error || voiceError || attachmentError
      ? 'concerned'
      : isRecording
        ? 'listening'
        : isStreaming
          ? streamingText
            ? 'speaking'
            : 'thinking'
          : isSpeaking
            ? 'speaking'
            : petSettings.mode === 'focus'
              ? 'focused'
              : petSettings.mode === 'quiet'
                ? 'sleepy'
                : 'idle';

  const companionAudio = isRecording
    ? Math.min(1, micLevel * 2.5)
    : isSpeaking
      ? speakingAmplitude
      : 0;

  const handleSend = async () => {
    if (isStreaming || needsVisionConsent) return;
    const text = input.trim();
    if (!text && !hasReadyAttachments && !hasAttachedScreen) return;
    if (isSpeaking && voiceSettings.bargeIn) {
      stopSpeaking();
    }
    const started = await sendMessage(text);
    if (started) {
      setInput('');
      setToolsOpen(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void ingestFiles(currentConversationId, pastedFiles, langHint);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (!isDragging) setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      void ingestFiles(currentConversationId, files, langHint);
    }
  };

  const finishVoiceCapture = async () => {
    const transcript = await stopRecordingAndTranscribe(langHint);
    if (!transcript) return;
    setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
    inputRef.current?.focus();
  };

  const handleMicToggle = () => {
    if (isRecording) {
      void finishVoiceCapture();
    } else {
      void startRecording(langHint);
    }
  };

  const handlePttDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    pttStartedAtRef.current = Date.now();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events in tests
    }
    void startRecording(langHint);
  };

  const handlePttUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const elapsed = Date.now() - pttStartedAtRef.current;
    if (elapsed < 280) {
      void cancelRecording();
      return;
    }
    void finishVoiceCapture();
  };

  const handlePttCancel = () => {
    void cancelRecording();
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1800);
    } catch {
      // Clipboard write unavailable
    }
  };

  const handleStartEditMessage = (msgId: string, content: string) => {
    setEditingMsgId(msgId);
    setEditingMsgText(content);
  };

  const handleConfirmEditMessage = async (msgId: string) => {
    const ok = await editAndResendMessage(msgId, editingMsgText);
    if (ok) {
      setEditingMsgId(null);
      setEditingMsgText('');
    }
  };

  return (
    <div
      className={`chat-view ${isDragging ? 'chat-view-dragging' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="drop-overlay" role="status">
          <Paperclip size={28} aria-hidden="true" />
          <p>{t('chat.dropHint')}</p>
        </div>
      )}

      {/* Top status, model picker & quick companion/drawer controls */}
      <div className="chat-topbar">
        <div className="chat-topbar-left">
          <div className="chat-model-picker">
            <label htmlFor="model-select" className="chat-model-label">
              {t('chat.modelLabel')}
            </label>
            <ModelPicker
              providers={providers}
              routingMode={routingMode}
              selectedProviderId={selectedProviderId}
              selectedModelId={selectedModelId}
              disabled={isStreaming}
              onSelectAuto={() => void setAutoRoutingMode()}
              onSelectModel={(pid, mid) => setSelectedModel(pid, mid)}
              onOpenProvidersSettings={() => onOpenSettings('providers')}
            />
          </div>

          <div className="chat-companion-controls">
            <Select
              ariaLabel={t('companion.modeLabel')}
              className="chat-mode-select"
              value={petSettings.mode}
              onChange={(val) =>
                void updatePetSettings({ mode: val as InteractionMode })
              }
              minMenuWidth={148}
              options={MODES.map((m) => ({
                value: m,
                label: t(`companion.modes.${m}`),
              }))}
            />

            <button
              type="button"
              className={`pet-quick-btn ${petSettings.muted ? 'pet-quick-btn-muted' : ''}`}
              onClick={() => void updatePetSettings({ muted: !petSettings.muted })}
              title={petSettings.muted ? t('companion.quickUnmute') : t('companion.quickMute')}
              aria-label={
                petSettings.muted ? t('companion.quickUnmute') : t('companion.quickMute')
              }
            >
              {petSettings.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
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
              {petSettings.visible ? <Orbit size={14} /> : <EyeOff size={14} />}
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

        <div className="chat-tool-triggers">
          <button
            type="button"
            className={`chat-tool-btn ${activeDrawer === 'tasks' ? 'chat-tool-btn-active' : ''}`}
            onClick={() => onToggleDrawer('tasks')}
          >
            <Bot size={14} aria-hidden="true" />
            <span>{t('chat.toolsTasks')}</span>
            {pendingApprovalCount > 0 && (
              <span className="chat-tool-badge">{pendingApprovalCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`chat-tool-btn ${activeDrawer === 'computer' ? 'chat-tool-btn-active' : ''}`}
            onClick={() => {
              if (activeDrawer === 'computer' || isScreenActive || attachedToChat) {
                onToggleDrawer('computer');
              } else {
                openScreenPicker('inspect_once');
              }
            }}
          >
            <Monitor size={14} aria-hidden="true" />
            <span>{t('chat.toolsScreen')}</span>
            {isScreenActive && (
              <span className="chat-tool-badge">
                {computerSession.paused ? t('computer.sessionPausedBadge') : 'LIVE'}
              </span>
            )}
          </button>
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
              onClick={() => onOpenSettings('providers')}
            >
              {t('chat.addKeyBadge')}
            </button>
          )}
          {isOnline && hasConfiguredProvider && (
            <span className="status-badge status-badge-ok">{t('chat.readyBadge')}</span>
          )}
        </div>
      </div>

      {!disclosureAck && hasConfiguredProvider && !routingPolicy?.localOnly && (
        <div className="cloud-disclosure-banner" role="note">
          <div className="cloud-disclosure-text">
            <strong>{t('chat.disclosureTitle')}</strong>
            <span>{t('chat.disclosureBody')}</span>
          </div>
          <div className="cloud-disclosure-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onOpenSettings('privacy')}
            >
              {t('chat.disclosureAction')}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleDismissDisclosure}
            >
              {t('chat.disclosureDismiss')}
            </button>
          </div>
        </div>
      )}

      {(messages.length > 0 || isStreaming) && petSettings.mode !== 'hidden' && (
        <div className={`chat-companion-strip ${stageExpanded ? '' : 'chat-companion-strip-collapsed'}`}>
          {stageExpanded && (
            <div className="chat-companion-strip-viewport">
              <Suspense fallback={<div className="celestial-viewport celestial-viewport-compact" />}>
                <CelestialViewport
                  characterId={activeChar.id}
                  emotion={companionEmotion}
                  qualityTier={petSettings.qualityTier ?? 'auto'}
                  reducedMotion={petSettings.reducedMotion}
                  audioAmplitude={companionAudio}
                  compact
                  paused={!stageExpanded}
                  onActivate={onOpenCast}
                />
              </Suspense>
            </div>
          )}
          <div className="chat-companion-strip-info">
            <span className="chat-companion-strip-name">{activeCharName}</span>
            <span className="cap-badge">{t(`celestial.emotions.${companionEmotion}`)}</span>
          </div>
          <div className="chat-companion-strip-actions">
            {onOpenCast && (
              <button type="button" className="btn-secondary btn-xs" onClick={onOpenCast}>
                <Orbit size={12} aria-hidden="true" />
                <span>{t('celestial.openShowroom')}</span>
              </button>
            )}
            <button
              type="button"
              className="pet-quick-btn"
              onClick={() => setStageExpanded((prev) => !prev)}
              aria-label={stageExpanded ? t('celestial.stageToggleHide') : t('celestial.stageToggleShow')}
              title={stageExpanded ? t('celestial.stageToggleHide') : t('celestial.stageToggleShow')}
            >
              {stageExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>
      )}

      {/* Messages area */}
      <div
        ref={messagesListRef}
        className="chat-messages"
        onScroll={(e) => {
          const el = e.currentTarget;
          const convKey = currentConversationId || DRAFT_CONV_KEY;
          const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
          CONVERSATION_SCROLL_MEMORY.set(convKey, {
            scrollTop: el.scrollTop,
            nearBottom,
          });
        }}
      >
        {messages.length === 0 && !isStreaming && (
          <div className="chat-welcome">
            <div className="chat-welcome-stage">
              <Suspense fallback={<div className="celestial-viewport celestial-viewport-hero" />}>
                <CelestialViewport
                  characterId={activeChar.id}
                  emotion={companionEmotion}
                  qualityTier={petSettings.qualityTier ?? 'auto'}
                  reducedMotion={petSettings.reducedMotion}
                  audioAmplitude={companionAudio}
                  presentationMode="hero"
                  onActivate={onOpenCast}
                />
              </Suspense>
            </div>
            <h2>{activeCharName}</h2>
            <p className="character-scientific">{activeCharIdentity}</p>
            <p>{i18n.language === 'en' ? activeChar.taglineEn : activeChar.taglineAr}</p>

            {!isOnline && (
              <div className="welcome-notice welcome-notice-offline">
                {t('chat.offlineNotice')}
              </div>
            )}

            {isOnline && !hasConfiguredProvider && (
              <div className="welcome-notice">
                <p>{t('chat.missingKeyNotice')}</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => onOpenSettings('providers')}
                >
                  <KeyRound size={14} aria-hidden="true" />
                  <span>{t('chat.openApiSettings')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {messages.map((msg) => {
          const speaker = msg.role === 'assistant' ? resolveMessageSpeakerAttribution(msg) : null;
          const speakerProfile = speaker ? getCharacterProfile(speaker.characterId) : null;
          const speakerThumb =
            speaker && !speaker.isLegacyFallback && speakerProfile
              ? getCelestialPreviewImageUrl(speakerProfile.visual.textureSet)
              : undefined;
          const speakerLabel =
            speaker && speakerProfile
              ? speaker.isLegacyFallback
                ? t('chat.legacySpeakerBadge')
                : langHint === 'en'
                  ? speakerProfile.localizedName.en
                  : speakerProfile.localizedName.ar
              : null;
          const isThisMsgSpeaking = isSpeaking && speakingMessageId === msg.id;

          return (
            <div
              key={msg.id}
              className={`chat-bubble ${msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}
            >
              {msg.role === 'assistant' && (
                <span
                  className="chat-avatar-disk"
                  aria-hidden="true"
                  title={speakerLabel ?? undefined}
                >
                  {speakerThumb ? (
                    <img src={speakerThumb} alt="" className="chat-avatar-disk-img" draggable={false} />
                  ) : (
                    <Orbit size={14} />
                  )}
                </span>
              )}
              <div className="chat-bubble-content">
                {msg.role === 'assistant' && speakerLabel && (
                  <div className="msg-attribution-row">
                    <span className="cap-badge">{speakerLabel}</span>
                    {(speaker?.modelName || speaker?.modelId) && (
                      <span className="sidebar-conv-time">
                        {speaker.providerId ? `${speaker.providerId} · ` : ''}
                        {speaker.modelName || speaker.modelId}
                      </span>
                    )}
                  </div>
                )}

                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="msg-attachments-row">
                    {msg.attachments.map((att, idx) => (
                      <span key={att.id ?? idx} className="cap-badge">
                        {att.kind === 'image' ? <ImageIcon size={12} /> : <FileText size={12} />}{' '}
                        {att.name} ({formatByteSize(att.size)})
                      </span>
                    ))}
                  </div>
                )}

                {editingMsgId === msg.id ? (
                  <div className="msg-edit-box">
                    <textarea
                      className="chat-input"
                      value={editingMsgText}
                      onChange={(e) => setEditingMsgText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleConfirmEditMessage(msg.id);
                        } else if (e.key === 'Escape') {
                          setEditingMsgId(null);
                        }
                      }}
                      rows={2}
                      dir="auto"
                    />
                    <div className="msg-edit-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setEditingMsgId(null)}
                      >
                        {t('chat.cancelEdit')}
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={!editingMsgText.trim() || isStreaming}
                        onClick={() => void handleConfirmEditMessage(msg.id)}
                      >
                        {t('chat.saveResend')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <MarkdownRenderer content={msg.content} />
                )}

                {msg.knowledgeSources && msg.knowledgeSources.length > 0 && (
                  <div className="msg-knowledge-sources">
                    <span className="sidebar-conv-time">
                      <Database size={11} aria-hidden="true" /> {t('chat.knowledgeSourcesUsed')}
                    </span>
                    <div className="pdf-search-hits">
                      {msg.knowledgeSources.map((src, sIdx) => (
                        <span
                          key={`${src.filePath}-${src.lineRange}-${sIdx}`}
                          className="cap-badge"
                          title={src.filePath}
                        >
                          {src.fileName} · {src.lineRange}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="chat-bubble-footer">
                  <span className="chat-timestamp">
                    {new Date(msg.timestamp).toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>

                  <div className="msg-actions-row">
                    <button
                      type="button"
                      className="speak-msg-btn"
                      onClick={() => void handleCopyMessage(msg.id, msg.content)}
                      title={copiedMsgId === msg.id ? t('chat.copiedDone') : t('chat.copyMsg')}
                      aria-label={copiedMsgId === msg.id ? t('chat.copiedDone') : t('chat.copyMsg')}
                    >
                      {copiedMsgId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                    </button>

                    {msg.role === 'user' && !isStreaming && editingMsgId !== msg.id && (
                      <button
                        type="button"
                        className="speak-msg-btn"
                        onClick={() => handleStartEditMessage(msg.id, msg.content)}
                        title={t('chat.editResend')}
                        aria-label={t('chat.editResend')}
                      >
                        <Pencil size={13} />
                      </button>
                    )}

                    {msg.role === 'assistant' && !isStreaming && (
                      <button
                        type="button"
                        className="speak-msg-btn"
                        onClick={() => void regenerateResponse(msg.id)}
                        title={t('chat.regenerate')}
                        aria-label={t('chat.regenerate')}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}

                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        className="speak-msg-btn"
                        onClick={() =>
                          isThisMsgSpeaking
                            ? stopSpeaking()
                            : void speakText(msg.content, undefined, msg.characterId, msg.id)
                        }
                        title={isThisMsgSpeaking ? t('voice.stopSpeakingBtn') : t('voice.readAloud')}
                        aria-label={isThisMsgSpeaking ? t('voice.stopSpeakingBtn') : t('voice.readAloud')}
                      >
                        {isThisMsgSpeaking ? <Square size={13} /> : <Volume2 size={13} />}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {isStreaming && (
          <div className="chat-bubble chat-bubble-assistant">
            <span className="chat-avatar-disk" aria-hidden="true">
              {streamingCharThumb ? (
                <img src={streamingCharThumb} alt="" className="chat-avatar-disk-img" draggable={false} />
              ) : (
                <Orbit size={14} />
              )}
            </span>
            <div className="chat-bubble-content">
              <div className="msg-attribution-row">
                <span className="cap-badge">
                  {langHint === 'en' ? streamingChar.localizedName.en : streamingChar.localizedName.ar}
                </span>
                <span className="sidebar-conv-time">{t('chat.streamingBadge')}</span>
              </div>
              {streamingText ? (
                <MarkdownRenderer content={streamingText} streaming />
              ) : (
                <div className="chat-typing">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </div>
              )}
              <div className="chat-bubble-footer">
                <button
                  type="button"
                  className="speak-msg-btn"
                  onClick={cancelStream}
                  title={t('chat.stopStream')}
                  aria-label={t('chat.stopStream')}
                >
                  <Square size={12} /> <span>{t('chat.stopStream')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {pendingMemoryCandidates.length > 0 && (
          <div className="memory-suggest-card" role="region" aria-label={t('chat.memorySuggestTitle')}>
            <div className="approval-header">
              <strong>
                <Brain size={14} aria-hidden="true" /> {t('chat.memorySuggestTitle')}
              </strong>
            </div>
            {pendingMemoryCandidates.map((cand) => {
              const isEditing = editingCandidateId === cand.id;
              return (
                <div key={cand.id} className="root-row">
                  <div className="rollback-info" style={{ flex: 1 }}>
                    <span className="cap-badge">{cand.category}</span>
                    {isEditing ? (
                      <input
                        type="text"
                        className="api-key-input"
                        value={editCandText}
                        onChange={(e) => setEditCandText(e.target.value)}
                      />
                    ) : (
                      <span>{cand.content}</span>
                    )}
                  </div>
                  <div className="api-key-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        void approveMemoryCandidate(cand.id, {
                          content: isEditing ? editCandText : cand.content,
                        });
                        setEditingCandidateId(null);
                      }}
                    >
                      {t('chat.memorySuggestSave')}
                    </button>
                    {!isEditing && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setEditingCandidateId(cand.id);
                          setEditCandText(cand.content);
                        }}
                      >
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => dismissMemoryCandidate(cand.id)}
                    >
                      {t('chat.memorySuggestDismiss')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(error || voiceError) && (
          <div className="chat-error" role="alert">
            <span>
              <AlertTriangle size={14} aria-hidden="true" /> {error || voiceError}
            </span>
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

      {/* Unified Input Bar */}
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
              <div className="msg-actions-row">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void cancelRecording()}
                >
                  {t('voice.cancelMicBtn')}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => void finishVoiceCapture()}
                >
                  {t('voice.stopMicBtn')}
                </button>
              </div>
            )}
          </div>
        )}

        {isSpeaking && !isRecording && !isTranscribing && (
          <div className="voice-recording-bar" role="status">
            <span>{t('voice.assistantSpeaking')}</span>
            <button type="button" className="btn-secondary" onClick={stopSpeaking}>
              {t('voice.stopSpeakingBtn')}
            </button>
          </div>
        )}

        {isParsingFiles && (
          <div className="chat-usage-hint">{t('chat.parsingAttachments')}</div>
        )}

        {attachmentError && (
          <div className="chat-error" style={{ marginBottom: 8 }} role="alert">
            <span>
              <AlertTriangle size={14} aria-hidden="true" /> {attachmentError}
            </span>
            <button
              type="button"
              className="chat-error-dismiss"
              onClick={clearAttachmentError}
            >
              {t('chat.dismissError')}
            </button>
          </div>
        )}

        <ChatAttachmentsBar
          attachments={activeAttachments}
          locale={langHint}
          formatsModalOpen={formatsModalOpen}
          onOpenFormatsModal={() => setFormatsModalOpen(true)}
          onCloseFormatsModal={() => setFormatsModalOpen(false)}
          onOpenPdfStudy={(docId) => {
            setActivePdfDocId(docId);
            if (activeDrawer !== 'study') onToggleDrawer('study');
          }}
          onContextualPrompt={(promptText) => {
            setInput(promptText);
            setToolsOpen(false);
            inputRef.current?.focus();
          }}
          onRetryAttachment={(docId) => void retryAttachment(currentConversationId, docId, langHint)}
          onRemoveAttachment={(docId) => void removeAttachment(currentConversationId, docId)}
        />

        {needsVisionConsent && (
          <div className="cloud-disclosure-banner" style={{ margin: '0 0 8px' }} role="alert">
            <div className="cloud-disclosure-text">
              <strong>{t('chat.visionConsentTitle')}</strong>
              <span>{t('chat.visionConsentBody')}</span>
            </div>
            <button type="button" className="btn-primary" onClick={grantVisionConsent}>
              {t('chat.visionConsentBtn')}
            </button>
          </div>
        )}

        {(lastUsage || lastRouteDisplay) && !isStreaming && (
          <div className="chat-usage-hint">
            {lastRouteDisplay && (
              <span>
                {t('chat.routeHint', {
                  provider: lastRouteDisplay.providerLabel,
                  model: lastRouteDisplay.modelLabel,
                  reason: lastRouteDisplay.reason,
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

        {webSearchEnabled && (
          <div className="chat-usage-hint">
            <Globe size={12} /> <span>{t('chat.webSearchBadge')}</span>
          </div>
        )}

        <ChatScreenBar
          onQuickAsk={(q) => void sendMessage(q)}
          onOpenDrawer={() => {
            if (activeDrawer !== 'computer') onToggleDrawer('computer');
          }}
        />

        <div className="composer-tools-wrap">
          <Popover
            open={toolsOpen}
            anchorRef={toolsBtnRef}
            onClose={() => setToolsOpen(false)}
            preferredPlacement="top"
            align="start"
            preferredWidth={276}
            className="tools-popover-portal"
            ariaLabel={t('chat.toolsMenuBtn')}
          >
              <button
                type="button"
                className="tools-popover-item"
                onClick={() => {
                  setToolsOpen(false);
                  void pickAndAttach(currentConversationId, langHint);
                }}
              >
                <Paperclip size={14} /> <span>{t('chat.attachFilesBtn')}</span>
              </button>

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => {
                  setToolsOpen(false);
                  setFormatsModalOpen(true);
                }}
              >
                <Info size={14} /> <span>{t('chat.formatsBtn')}</span>
              </button>

              {hasReadyAttachments && (
                <button
                  type="button"
                  className="tools-popover-item"
                  onClick={() => {
                    setToolsOpen(false);
                    setInput((prev) => prev || t('chat.analyzeAttachmentsDefaultPrompt'));
                  }}
                >
                  <Sparkles size={14} /> <span>{t('chat.analyzeAttachmentAction')}</span>
                </button>
              )}

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => setKnowledgeEnabled(!knowledgeEnabled)}
              >
                <Database size={14} />
                <span>
                  {t('chat.knowledgeToggleLabel')}: {knowledgeEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => setWebSearchEnabled(!webSearchEnabled)}
              >
                <Globe size={14} />
                <span>
                  {t('chat.webSearchToggleLabel')}: {webSearchEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {hasReadyPdf && (
                <button
                  type="button"
                  className="tools-popover-item"
                  onClick={() => {
                    setToolsOpen(false);
                    onToggleDrawer('study');
                  }}
                >
                  <BookOpen size={14} /> <span>{t('chat.openPdfStudyContextual')}</span>
                </button>
              )}

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => {
                  setToolsOpen(false);
                  onToggleDrawer('tasks');
                }}
              >
                <Bot size={14} /> <span>{t('chat.toolsTasks')}</span>
              </button>

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => {
                  setToolsOpen(false);
                  openScreenPicker('inspect_once');
                }}
              >
                <Camera size={14} /> <span>{t('computer.inspectOnceAction')}</span>
              </button>

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => {
                  setToolsOpen(false);
                  openScreenPicker('session');
                }}
              >
                <Radio size={14} /> <span>{t('computer.startObservationAction')}</span>
              </button>

              <button
                type="button"
                className="tools-popover-item"
                onClick={() => {
                  setToolsOpen(false);
                  onToggleDrawer('computer');
                }}
              >
                <Monitor size={14} /> <span>{t('computer.openWorkspaceAction')}</span>
              </button>
          </Popover>

          <div className="chat-input-wrapper">
            <Tooltip content={t('chat.attachFilesBtn')}>
              <button
                type="button"
                className="chat-mic-btn"
                disabled={isStreaming || isParsingFiles}
                onClick={() => void pickAndAttach(currentConversationId, langHint)}
                aria-label={t('chat.attachFilesBtn')}
              >
                <Paperclip size={16} />
              </button>
            </Tooltip>

            <Tooltip content={t('chat.toolsMenuBtn')}>
              <button
                ref={toolsBtnRef}
                type="button"
                className={`chat-mic-btn ${toolsOpen ? 'chat-mic-btn-active' : ''}`}
                onClick={() => setToolsOpen((o) => !o)}
                aria-label={t('chat.toolsMenuBtn')}
                aria-expanded={toolsOpen}
              >
                <Wrench size={15} />
              </button>
            </Tooltip>

            {voiceSettings.pushToTalk ? (
              <button
                type="button"
                className={`chat-mic-btn ${isRecording ? 'chat-mic-btn-active' : ''}`}
                disabled={isStreaming || isTranscribing}
                onPointerDown={handlePttDown}
                onPointerUp={handlePttUp}
                onPointerCancel={handlePttCancel}
                title={t('voice.micHoldPtt')}
                aria-label={t('voice.micHoldPtt')}
              >
                <Mic size={16} />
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
                {isRecording ? <Square size={15} /> : <Mic size={16} />}
              </button>
            )}

            <textarea
              ref={inputRef}
              className="chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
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
                <Square size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="chat-send-btn"
                onClick={() => void handleSend()}
                disabled={(!input.trim() && !hasReadyAttachments && !hasAttachedScreen) || needsVisionConsent}
                aria-label={t('chat.send')}
              >
                <Send size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      <ScreenAssistPickerModal
        onOpenFullWorkspace={() => {
          closeScreenPicker();
          if (activeDrawer !== 'computer') onToggleDrawer('computer');
        }}
      />
    </div>
  );
}
