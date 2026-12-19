/**
 * Unified Chat Attachments Strip & Formats Capability Dialog (Phase 6).
 *
 * Displays ready attachments with type-specific contextual actions (PDF study/quiz,
 * DOCX summary, XLSX analysis, PPTX slides, Image inspection, Source-Code review),
 * honest stage-tagged error cards with actionable next steps, and exact supported
 * file extensions + size ceilings derived from `capability-registry`.
 *
 * @module renderer/components/chat/ChatAttachmentsBar
 */

import React from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  FileText,
  FileWarning,
  Image as ImageIcon,
  Info,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  extractFileExtension,
  formatByteSize,
  getAttachmentNextStepHint,
  getSupportedFormatCapabilities,
  type FileAttachmentKind,
} from '../../../shared/files/capability-registry';
import type { ActiveAttachment } from '../../stores/document-store';
import { Dialog, Tooltip } from '../ui';

interface ContextualPromptSpec {
  labelKey: string;
  promptKey: string;
}

const CONTEXTUAL_PROMPTS_BY_KIND: Record<
  Exclude<FileAttachmentKind, 'unsupported'>,
  ContextualPromptSpec[]
> = {
  pdf: [
    { labelKey: 'chat.actionPdfSummarize', promptKey: 'chat.contextualPromptPdfSummarize' },
    { labelKey: 'chat.actionPdfQuiz', promptKey: 'chat.contextualPromptPdfQuiz' },
  ],
  docx: [{ labelKey: 'chat.actionDocxSummarize', promptKey: 'chat.contextualPromptDocx' }],
  xlsx: [{ labelKey: 'chat.actionXlsxAnalyze', promptKey: 'chat.contextualPromptXlsx' }],
  pptx: [{ labelKey: 'chat.actionPptxExtract', promptKey: 'chat.contextualPromptPptx' }],
  image: [{ labelKey: 'chat.actionImageUnderstand', promptKey: 'chat.contextualPromptImage' }],
  text: [{ labelKey: 'chat.actionCodeReview', promptKey: 'chat.contextualPromptText' }],
};

interface ChatAttachmentsBarProps {
  attachments: ActiveAttachment[];
  locale: 'ar' | 'en';
  formatsModalOpen: boolean;
  onOpenFormatsModal: () => void;
  onCloseFormatsModal: () => void;
  onOpenPdfStudy: (docId: string) => void;
  onContextualPrompt: (promptText: string) => void;
  onRetryAttachment: (docId: string) => void;
  onRemoveAttachment: (docId: string) => void;
}

export default function ChatAttachmentsBar({
  attachments,
  locale,
  formatsModalOpen,
  onOpenFormatsModal,
  onCloseFormatsModal,
  onOpenPdfStudy,
  onContextualPrompt,
  onRetryAttachment,
  onRemoveAttachment,
}: ChatAttachmentsBarProps) {
  const { t } = useTranslation();
  const isEn = locale === 'en';
  const formatSpecs = getSupportedFormatCapabilities();

  return (
    <>
      {attachments.length > 0 && (
        <div className="attachment-strip-section">
          <div className="attachment-strip-header">
            <span className="sidebar-conv-time">
              {attachments.filter((a) => a.status === 'ready').length} / {attachments.length}
            </span>
            <button
              type="button"
              className="cap-badge chat-screen-chip-btn"
              onClick={onOpenFormatsModal}
            >
              <Info size={11} aria-hidden="true" />
              <span>{t('chat.formatsBtn')}</span>
            </button>
          </div>

          <div className="attachment-strip">
            {attachments.map((att) => {
              const IconComp =
                att.status !== 'ready'
                  ? FileWarning
                  : att.kind === 'image'
                    ? ImageIcon
                    : att.kind === 'xlsx'
                      ? FileSpreadsheet
                      : FileText;

              const contextualActions =
                att.status === 'ready' && att.kind !== 'unsupported'
                  ? CONTEXTUAL_PROMPTS_BY_KIND[att.kind]
                  : [];

              const nextStepHint =
                att.status !== 'ready'
                  ? getAttachmentNextStepHint({
                      ext: extractFileExtension(att.fileName),
                      failureStage: att.failureStage,
                      locale,
                    })
                  : null;

              return (
                <div
                  key={att.id}
                  className={`attachment-card ${
                    att.status !== 'ready' ? 'attachment-card-error' : ''
                  }`}
                >
                  <div className="attachment-card-top">
                    <div className="attachment-card-main">
                      <IconComp size={15} aria-hidden="true" />
                      <div className="attachment-card-meta">
                        <strong title={att.fileName}>{att.fileName}</strong>
                        <span>
                          {att.status === 'ready'
                            ? `${att.kind.toUpperCase()} · ${formatByteSize(att.byteLength)}${
                                att.numPages
                                  ? ` · ${att.numPages} p`
                                  : att.itemCount
                                    ? ` · ${att.itemCount}`
                                    : ''
                              }`
                            : `${att.failureStage ? `[${att.failureStage}] ` : ''}${att.error ?? ''}`}
                        </span>
                      </div>
                    </div>

                    <div className="attachment-card-actions">
                      {att.status === 'error' && (
                        <Tooltip content={t('chat.retryAttachment')}>
                          <button
                            type="button"
                            className="chat-error-dismiss"
                            aria-label={t('chat.retryAttachment')}
                            onClick={() => onRetryAttachment(att.id)}
                          >
                            <RotateCcw size={13} />
                          </button>
                        </Tooltip>
                      )}
                      <button
                        type="button"
                        className="chat-error-dismiss"
                        aria-label={t('chat.removeAttachment')}
                        title={t('chat.removeAttachment')}
                        onClick={() => onRemoveAttachment(att.id)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  {att.warning && att.status === 'ready' && (
                    <div className="attachment-card-note">{att.warning}</div>
                  )}

                  {nextStepHint && (
                    <div className="attachment-card-nextstep">
                      <span>{nextStepHint}</span>
                      <button
                        type="button"
                        className="chat-error-dismiss"
                        onClick={onOpenFormatsModal}
                      >
                        {t('chat.formatsBtn')}
                      </button>
                    </div>
                  )}

                  {att.status === 'ready' && (att.kind === 'pdf' || contextualActions.length > 0) && (
                    <div className="attachment-card-contextual">
                      {att.kind === 'pdf' && (
                        <button
                          type="button"
                          className="cap-badge chat-screen-chip-btn"
                          onClick={() => onOpenPdfStudy(att.id)}
                        >
                          <BookOpen size={11} aria-hidden="true" />
                          <span>{t('chat.openPdfInDrawer')}</span>
                        </button>
                      )}
                      {contextualActions.map((act) => (
                        <button
                          key={act.labelKey}
                          type="button"
                          className="cap-badge chat-screen-chip-btn"
                          onClick={() =>
                            onContextualPrompt(t(act.promptKey, { name: att.fileName }))
                          }
                        >
                          <Sparkles size={10} aria-hidden="true" />
                          <span>{t(act.labelKey)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Dialog
        open={formatsModalOpen}
        onClose={onCloseFormatsModal}
        title={t('chat.formatsTitle')}
        subtitle={t('chat.formatsSubtitle')}
        closeLabel={t('chat.dismissError')}
        maxWidth={640}
        footer={
          <button type="button" className="btn-primary" onClick={onCloseFormatsModal}>
            {t('chat.dismissError')}
          </button>
        }
      >
        <div className="formats-modal-list">
          {formatSpecs.map((spec) => (
            <div key={spec.kind} className="formats-modal-row">
              <div className="formats-modal-row-head">
                <strong>{isEn ? spec.titleEn : spec.titleAr}</strong>
                <span className="cap-badge" dir="ltr">
                  Max {spec.maxBytesLabel}
                </span>
              </div>
              <code className="model-tech-code" dir="ltr">
                {spec.extensionsLabel}
              </code>
              <p className="api-key-desc">{isEn ? spec.noteEn : spec.noteAr}</p>
            </div>
          ))}

          <div className="guidance-warnings">
            <strong>{t('chat.formatsUnsupportedHeading')}</strong>
            <p>{t('chat.formatsUnsupportedBody')}</p>
          </div>
        </div>
      </Dialog>
    </>
  );
}
