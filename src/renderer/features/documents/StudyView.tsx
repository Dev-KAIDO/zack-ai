/**
 * Built-in PDF Viewer & Context-Aware Study Workspace (Phase 2 Upgraded).
 *
 * Implements AUD-007 (document-level chunk RAG beyond 5k truncation),
 * AUD-008 (scanned/empty-text-layer detection & explicit Vision OCR fallback),
 * and AUD-009 (verified page citations jumping straight to grounded pages),
 * synchronized with `useDocumentStore` so PDFs attached in Chat open side-by-side.
 *
 * @module renderer/features/documents/StudyView
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  ScanText,
  Sparkles,
  Volume2,
  Square,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  type PDFDocumentProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {
  buildCharacterSystemPrompt,
  getCharacterProfile,
  normalizeCharacterId,
} from '../../../shared/characters/catalog';
import {
  retrieveRelevantPdfChunks,
  SCANNED_PAGE_MIN_CHARS,
  verifyPageCitations,
  type PdfExtractedPage,
} from '../../../shared/documents/pdf-retrieval';
import type {
  ChatMessage,
  StudyBookmark,
  StudyNote,
  StudyQuizQuestion,
} from '../../../shared/types';
import {
  addStudyBookmark,
  addStudyNote,
  getBookmarksForDoc,
  getNotesForDoc,
  removeStudyBookmark,
  removeStudyNote,
} from '../../db/database';
import { useChatStore } from '../../stores/chat-store';
import {
  base64ToUint8Array,
  DRAFT_CONV_KEY,
  useDocumentStore,
} from '../../stores/document-store';
import { useVoiceStore } from '../../stores/voice-store';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function parseQuizQuestions(raw: string): StudyQuizQuestion[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    const jsonStr = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned;
    const obj = JSON.parse(jsonStr) as { questions?: unknown };
    if (!Array.isArray(obj.questions)) return [];
    return obj.questions
      .filter((q) => typeof q === 'object' && q !== null)
      .map((q, idx) => {
        const item = q as Partial<StudyQuizQuestion>;
        return {
          id: `quiz-${idx}-${Date.now()}`,
          question: typeof item.question === 'string' ? item.question : '',
          options: Array.isArray(item.options) ? item.options.map(String) : [],
          correctIndex: typeof item.correctIndex === 'number' ? item.correctIndex : 0,
          explanation: typeof item.explanation === 'string' ? item.explanation : '',
          pageReference: typeof item.pageReference === 'string' ? item.pageReference : undefined,
        };
      })
      .filter((q) => q.question && q.options.length >= 2);
  } catch {
    return [];
  }
}

type StudyMode = 'explain' | 'summarize' | 'quiz' | 'flashcards' | 'definitions' | 'ask';

export default function StudyView() {
  const { t, i18n } = useTranslation();
  const {
    currentConversationId,
    providers,
    hasConfiguredProvider,
    hasLocalProvider,
    routingMode,
    isOnline,
    selectedProviderId,
    selectedModelId,
    petSettings,
  } = useChatStore();
  const { speakText, isSpeaking, stopSpeaking } = useVoiceStore();

  const {
    byConv,
    activePdfDocId,
    pickAndAttach,
    registerPickedPdf,
    applyPdfOcrText,
    setActivePdfDocId,
  } = useDocumentStore();

  const convDocs = useMemo(
    () =>
      (byConv[currentConversationId || DRAFT_CONV_KEY] ?? []).filter(
        (d) => d.kind === 'pdf' && d.status === 'ready'
      ),
    [byConv, currentConversationId]
  );

  const syncedAttachment = useMemo(
    () => convDocs.find((d) => d.id === activePdfDocId) ?? convDocs[0] ?? null,
    [convDocs, activePdfDocId]
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const loadedSyncIdRef = useRef<string | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [docKey, setDocKey] = useState('');
  const [docName, setDocName] = useState('');
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1.15);

  const [pageText, setPageText] = useState('');
  const [selectedText, setSelectedText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<number[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [scope, setScope] = useState<'document' | 'page'>('document');
  const [bookmarks, setBookmarks] = useState<StudyBookmark[]>([]);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [noteInput, setNoteInput] = useState('');

  const [studyQuestion, setStudyQuestion] = useState('');
  const [studyAnswer, setStudyAnswer] = useState('');
  const [quizQuestions, setQuizQuestions] = useState<StudyQuizQuestion[]>([]);
  const [quizChoices, setQuizChoices] = useState<Record<string, number>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRunningOcr, setIsRunningOcr] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeChar = getCharacterProfile(petSettings.activeCharacterId);
  const allowProactiveReaction =
    petSettings.visible && !petSettings.muted && petSettings.mode !== 'quiet' && petSettings.mode !== 'hidden';

  const hasVisionCapability = useMemo(
    () =>
      providers.some(
        (p) =>
          p.isConfigured &&
          (isOnline || Boolean(p.isLocal)) &&
          p.models.some((m) => m.capabilities.vision)
      ),
    [providers, isOnline]
  );

  const loadDocMetadata = useCallback(async (key: string) => {
    const [bms, nts] = await Promise.all([getBookmarksForDoc(key), getNotesForDoc(key)]);
    setBookmarks(bms);
    setNotes(nts);
  }, []);

  const openFromAttachment = useCallback(
    async (id: string, fileName: string, dataBase64: string) => {
      try {
        const bytes = base64ToUint8Array(dataBase64);
        const doc = await getDocument({ data: bytes }).promise;
        setPdfDoc(doc);
        setDocKey(id);
        setDocName(fileName);
        setNumPages(doc.numPages);
        setPageNumber(1);
        setSelectedText('');
        setSearchHits([]);
        setStudyAnswer('');
        setQuizQuestions([]);
        setQuizChoices({});
        loadedSyncIdRef.current = id;
        await loadDocMetadata(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('study.loadError'));
      }
    },
    [loadDocMetadata, t]
  );

  // Sync automatically with active PDF attached in current conversation
  useEffect(() => {
    if (syncedAttachment?.dataBase64 && syncedAttachment.id !== loadedSyncIdRef.current) {
      void openFromAttachment(
        syncedAttachment.id,
        syncedAttachment.fileName,
        syncedAttachment.dataBase64
      );
    }
  }, [syncedAttachment, openFromAttachment]);

  const handleOpenPdf = async () => {
    setError(null);
    try {
      const picked = await window.electronAPI.docs.pickPdf();
      if (!picked) return;

      const registered = await registerPickedPdf(currentConversationId, picked);
      if (registered.dataBase64) {
        await openFromAttachment(registered.id, registered.fileName, registered.dataBase64);
      }

      if (allowProactiveReaction) {
        window.electronAPI.chat.updateMood('curious');
        window.electronAPI.chat.showBubble(
          i18n.language === 'en' ? `Opened ${picked.fileName}` : `فتحت ${picked.fileName}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('study.loadError'));
    }
  };

  // Render active page canvas + selectable text layer
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let currentRenderTask: { cancel: () => void } | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale: zoom });
        const canvas = canvasRef.current;
        const textLayerDiv = textLayerRef.current;
        if (!canvas || !textLayerDiv) return;

        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.height = Math.floor(viewport.height);
        canvas.width = Math.floor(viewport.width);

        const renderTask = page.render({ canvasContext: context, viewport, canvas });
        currentRenderTask = renderTask;
        await renderTask.promise;
        if (cancelled) return;

        const textContent = await page.getTextContent();
        if (cancelled) return;

        const extractedFromPdf = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        const ocrOverride = syncedAttachment?.ocrPages?.includes(pageNumber)
          ? syncedAttachment.pages?.find((p) => p.pageNumber === pageNumber)?.text
          : undefined;

        setPageText(ocrOverride && extractedFromPdf.length < SCANNED_PAGE_MIN_CHARS ? ocrOverride : extractedFromPdf);

        textLayerDiv.innerHTML = '';
        textLayerDiv.style.width = `${canvas.width}px`;
        textLayerDiv.style.height = `${canvas.height}px`;
        textLayerDiv.style.setProperty('--scale-factor', String(zoom));

        const textLayer = new TextLayer({
          textContentSource: textContent,
          container: textLayerDiv,
          viewport,
        });
        await textLayer.render();
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          if (!/cancel/i.test(msg)) {
            setError(msg || t('study.renderError'));
          }
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      try {
        currentRenderTask?.cancel();
      } catch {
        // Ignore cancel cleanup
      }
    };
  }, [pdfDoc, pageNumber, zoom, t, syncedAttachment]);

  const captureSelection = () => {
    const sel = window.getSelection()?.toString().trim() ?? '';
    if (sel) {
      setSelectedText(sel);
    }
  };

  const handleSearchInPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfDoc || !searchQuery.trim() || isSearching) return;
    setIsSearching(true);
    const q = searchQuery.trim().toLowerCase();
    const hits: number[] = [];

    try {
      const indexedPages = syncedAttachment?.pages;
      if (indexedPages && indexedPages.length === pdfDoc.numPages) {
        for (const p of indexedPages) {
          if (p.text.toLowerCase().includes(q)) hits.push(p.pageNumber);
        }
      } else {
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          const page = await pdfDoc.getPage(p);
          const content = await page.getTextContent();
          const text = content.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .toLowerCase();
          if (text.includes(q)) {
            hits.push(p);
          }
        }
      }
      setSearchHits(hits);
      if (hits.length > 0) {
        setPageNumber(hits[0]);
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleRunVisionOcr = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !pdfDoc || isRunningOcr) return;
    if (!hasVisionCapability) {
      setError(t('study.ocrUnavailable'));
      return;
    }

    setError(null);
    setIsRunningOcr(true);

    try {
      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');

      const extractedText = await new Promise<string>((resolve, reject) => {
        const requestId = crypto.randomUUID();
        let accumulated = '';
        const cleanup = () => {
          offChunk();
          offDone();
          offError();
        };
        const offChunk = window.electronAPI.ai.onChunk(({ requestId: rid, chunk }) => {
          if (rid === requestId) accumulated += chunk;
        });
        const offDone = window.electronAPI.ai.onComplete(({ requestId: rid, fullText }) => {
          if (rid !== requestId) return;
          cleanup();
          resolve(fullText.trim() || accumulated.trim());
        });
        const offError = window.electronAPI.ai.onError(({ requestId: rid, error: errMsg }) => {
          if (rid !== requestId) return;
          cleanup();
          reject(new Error(errMsg));
        });

        window.electronAPI.ai.sendMessage(
          requestId,
          [
            {
              id: crypto.randomUUID(),
              role: 'user',
              content:
                i18n.language === 'en'
                  ? `Transcribe all readable text from this scanned PDF page (${docName}, Page ${pageNumber}) faithfully without inventing missing lines.`
                  : `انسخ كل النص المقروء من هذه الصفحة الممسوحة (${docName}، صفحة ${pageNumber}) بدقة وأمانة دون إضافة نص غير موجود.`,
              timestamp: Date.now(),
            },
          ],
          {
            providerId: routingMode === 'auto' ? 'auto' : selectedProviderId,
            model: routingMode === 'auto' ? undefined : selectedModelId,
            routingMode,
            taskType: 'vision',
            requireVision: true,
            images: [{ mimeType: 'image/png', dataBase64: base64 }],
            isOffline: !isOnline,
          }
        );
      });

      if (extractedText) {
        setPageText(extractedText);
        if (syncedAttachment) {
          await applyPdfOcrText(currentConversationId, syncedAttachment.id, pageNumber, extractedText);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('study.aiError'));
    } finally {
      setIsRunningOcr(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!docKey) return;
    const existing = bookmarks.find((b) => b.pageNumber === pageNumber);
    if (existing) {
      await removeStudyBookmark(existing.id);
    } else {
      await addStudyBookmark({
        id: crypto.randomUUID(),
        docKey,
        pageNumber,
        label: `${t('study.pageLabel')} ${pageNumber}`,
        createdAt: Date.now(),
      });
    }
    await loadDocMetadata(docKey);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docKey || !noteInput.trim()) return;
    await addStudyNote({
      id: crypto.randomUUID(),
      docKey,
      pageNumber,
      quote: selectedText || undefined,
      note: noteInput.trim(),
      createdAt: Date.now(),
    });
    setNoteInput('');
    await loadDocMetadata(docKey);
  };

  const runStudyAI = (promptText: string, mode: StudyMode): Promise<string> => {
    return new Promise((resolve, reject) => {
      if ((!isOnline && !hasLocalProvider) || !hasConfiguredProvider) {
        reject(new Error(t('study.needOnlineAndKey')));
        return;
      }

      const requestId = crypto.randomUUID();
      let accumulated = '';

      const cleanup = () => {
        offChunk();
        offDone();
        offError();
      };

      const offChunk = window.electronAPI.ai.onChunk(({ requestId: rid, chunk }) => {
        if (rid !== requestId) return;
        accumulated += chunk;
        if (mode !== 'quiz') {
          setStudyAnswer(accumulated);
        }
      });

      const offDone = window.electronAPI.ai.onComplete(({ requestId: rid, fullText }) => {
        if (rid !== requestId) return;
        cleanup();
        const final = fullText.trim() || accumulated.trim();
        resolve(final);
      });

      const offError = window.electronAPI.ai.onError(({ requestId: rid, error: errMsg }) => {
        if (rid !== requestId) return;
        cleanup();
        reject(new Error(errMsg));
      });

      const charSys = buildCharacterSystemPrompt(activeChar.id, {
        allowHumor: petSettings.humorEnabled !== false && petSettings.mode !== 'focus',
        language: i18n.language === 'en' ? 'en' : 'ar',
      });

      // Document-level retrieval across all indexed chunks when scope === 'document' (AUD-007)
      let docContext = '';
      if (scope === 'document' && syncedAttachment?.chunks && syncedAttachment.chunks.length > 0) {
        const retrieved = retrieveRelevantPdfChunks(
          syncedAttachment.chunks,
          syncedAttachment.emptyTextPages ?? [],
          promptText,
          { currentPage: pageNumber, maxChunks: 7, maxTotalChars: 11_000 }
        );
        docContext = retrieved.chunks
          .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
          .join('\n\n');
      } else {
        docContext = pageText
          ? `[Page ${pageNumber}]\n${pageText.slice(0, 8000)}`
          : `(No extractable text on page ${pageNumber})`;
      }

      const systemPrompt = `${charSys}

You are assisting the user in studying the PDF "${docName}" (${numPages} pages, viewing page ${pageNumber}).
Cite exact source pages strictly in [Page X] or [ص X] format matching ONLY pages present in the provided context.`;

      const contextBlock = [
        `Document: ${docName} | Viewing Page: ${pageNumber}/${numPages} | Scope: ${scope}`,
        selectedText ? `Selected Passage:\n"""\n${selectedText.slice(0, 2500)}\n"""` : '',
        docContext ? `Retrieved Grounded Context:\n"""\n${docContext}\n"""` : '',
        `Request: ${promptText}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const messages: ChatMessage[] = [
        {
          id: crypto.randomUUID(),
          role: 'user',
          content: contextBlock,
          timestamp: Date.now(),
        },
      ];

      window.electronAPI.chat.updateState('thinking');
      window.electronAPI.ai.sendMessage(requestId, messages, {
        providerId: routingMode === 'auto' ? 'auto' : selectedProviderId,
        model: routingMode === 'auto' ? undefined : selectedModelId,
        routingMode,
        taskType: 'document_analysis',
        isOffline: !isOnline,
        systemPrompt,
      });
    });
  };

  const handleStudyAction = async (mode: StudyMode) => {
    if (!pdfDoc || isAnalyzing) return;
    setError(null);
    setIsAnalyzing(true);
    if (mode !== 'quiz') {
      setStudyAnswer('');
    }

    try {
      const isEn = i18n.language === 'en';
      if (mode === 'explain') {
        const prompt = selectedText
          ? isEn
            ? 'Explain the selected passage clearly with an example and cite exact [Page X].'
            : 'اشرح النص المحدد بوضوح مع مثال وذكر رقم الصفحة بصيغة [ص X].'
          : isEn
            ? 'Explain the main concepts clearly from the retrieved pages and cite exact [Page X].'
            : 'اشرح الأفكار الأساسية بوضوح مع توثيق الصفحات بصيغة [ص X].';
        const ans = await runStudyAI(prompt, 'explain');
        setStudyAnswer(ans);
        window.electronAPI.chat.updateMood('happy');
      } else if (mode === 'summarize') {
        const prompt = isEn
          ? 'Summarize key takeaways concisely with exact [Page X] citations.'
          : 'لخّص أهم الأفكار في نقاط واضحة مع توثيق أرقام الصفحات [ص X].';
        const ans = await runStudyAI(prompt, 'summarize');
        setStudyAnswer(ans);
        window.electronAPI.chat.updateMood('happy');
      } else if (mode === 'flashcards') {
        const prompt = isEn
          ? 'Create 5 concise Q&A study flashcards based strictly on the document text, citing [Page X] for each card.'
          : 'أنشئ 5 بطاقات استذكار (سؤال وجواب مختصر) مستندة إلى النص مع ذكر [ص X] لكل بطاقة.';
        const ans = await runStudyAI(prompt, 'flashcards');
        setStudyAnswer(ans);
      } else if (mode === 'definitions') {
        const prompt = isEn
          ? 'Extract the core key terms and exact definitions with [Page X] citations.'
          : 'استخرج المصطلحات الأساسية وتعريفاتها الدقيقة مع ذكر [ص X] لكل مصطلح.';
        const ans = await runStudyAI(prompt, 'definitions');
        setStudyAnswer(ans);
      } else if (mode === 'ask') {
        if (!studyQuestion.trim()) return;
        const ans = await runStudyAI(studyQuestion.trim(), 'ask');
        setStudyAnswer(ans);
        window.electronAPI.chat.updateMood('happy');
      } else if (mode === 'quiz') {
        const prompt = isEn
          ? `Generate 3 multiple-choice revision questions based on the context around page ${pageNumber}. Return ONLY JSON: { "questions": [ { "question": "...", "options": ["A","B","C","D"], "correctIndex": 0, "explanation": "...", "pageReference": "Page ${pageNumber}" } ] }`
          : `أنشئ 3 أسئلة اختيار من متعدد للمراجعة اعتماداً على السياق وحول الصفحة ${pageNumber}. أعد JSON فقط بالشكل: { "questions": [ { "question": "...", "options": ["أ","ب","ج","د"], "correctIndex": 0, "explanation": "...", "pageReference": "ص ${pageNumber}" } ] }`;
        const raw = await runStudyAI(prompt, 'quiz');
        const parsed = parseQuizQuestions(raw);
        if (parsed.length === 0) {
          setStudyAnswer(raw);
        } else {
          setQuizQuestions(parsed);
          setQuizChoices({});
        }
        window.electronAPI.chat.updateMood('curious');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('study.aiError'));
      window.electronAPI.chat.updateMood('sad');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectQuizOption = (questionId: string, optionIdx: number, correctIdx: number) => {
    setQuizChoices((prev) => ({ ...prev, [questionId]: optionIdx }));
    if (allowProactiveReaction) {
      if (optionIdx === correctIdx) {
        window.electronAPI.chat.updateMood('excited');
      } else {
        window.electronAPI.chat.updateMood('curious');
      }
    }
  };

  const activePages: PdfExtractedPage[] = useMemo(() => {
    if (syncedAttachment?.pages && syncedAttachment.pages.length > 0) {
      return syncedAttachment.pages;
    }
    return numPages > 0 ? [{ pageNumber, text: pageText }] : [];
  }, [syncedAttachment, numPages, pageNumber, pageText]);

  const verifiedCitations = useMemo(
    () => (studyAnswer && activePages.length > 0 ? verifyPageCitations(studyAnswer, activePages) : []),
    [studyAnswer, activePages]
  );

  const isCurrentPageEmptyText =
    Boolean(pdfDoc) && pageText.trim().length < SCANNED_PAGE_MIN_CHARS;
  const isOcrPageApplied = Boolean(syncedAttachment?.ocrPages?.includes(pageNumber));
  const isBookmarked = bookmarks.some((b) => b.pageNumber === pageNumber);

  return (
    <div className="study-view">
      <div className="tasks-header">
        <div>
          <h2>{t('study.title')}</h2>
          <p className="api-key-desc">{t('study.subtitle')}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void handleOpenPdf()}>
          <BookOpen size={14} aria-hidden="true" />
          <span>{t('study.openPdfBtn')}</span>
        </button>
      </div>

      {convDocs.length > 1 && (
        <div className="pdf-search-hits">
          {convDocs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              className={`cap-badge ${doc.id === syncedAttachment?.id ? 'model-card-active' : ''}`}
              onClick={() => setActivePdfDocId(doc.id)}
            >
              <FileText size={12} aria-hidden="true" /> {doc.fileName}
            </button>
          ))}
        </div>
      )}

      <div className="settings-feedback settings-feedback-ok">{t('study.externalNotice')}</div>

      {error && (
        <div className="chat-error" role="alert">
          <span>
            <AlertTriangle size={14} aria-hidden="true" /> {error}
          </span>
          <button type="button" className="chat-error-dismiss" onClick={() => setError(null)}>
            {t('chat.dismissError')}
          </button>
        </div>
      )}

      {!pdfDoc ? (
        <div className="settings-info-card">
          <p className="api-key-desc">{t('study.emptyState')}</p>
          <div className="api-key-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                void pickAndAttach(currentConversationId, i18n.language === 'en' ? 'en' : 'ar')
              }
            >
              <span>{t('study.attachAnyBtn')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="study-split">
          {/* Reader Pane */}
          <div className="study-reader-pane">
            <div className="pdf-toolbar">
              <div className="pdf-nav-group">
                <strong className="source-name" title={docName}>
                  <FileText size={14} aria-hidden="true" /> {docName}
                </strong>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={pageNumber <= 1}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="cap-badge" dir="ltr">
                  {pageNumber} / {numPages}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={pageNumber >= numPages}
                  onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
                  aria-label="Next page"
                >
                  <ChevronRight size={14} />
                </button>
                <button
                  type="button"
                  className={`btn-secondary ${isBookmarked ? 'chat-tool-btn-active' : ''}`}
                  onClick={() => void handleToggleBookmark()}
                  title={t('study.bookmarkBtn')}
                  aria-label={t('study.bookmarkBtn')}
                >
                  <Bookmark size={14} />
                </button>
              </div>

              <div className="pdf-nav-group">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                >
                  -
                </button>
                <span className="cap-badge" dir="ltr">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
                >
                  +
                </button>
              </div>
            </div>

            {isCurrentPageEmptyText && (
              <div className="cloud-disclosure-banner" style={{ margin: 0 }}>
                <div className="cloud-disclosure-text">
                  <strong>
                    <ScanText size={14} aria-hidden="true" /> {t('study.ocrBannerEmpty')}
                  </strong>
                  {!hasVisionCapability && <span>{t('study.ocrUnavailable')}</span>}
                </div>
                {hasVisionCapability && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={isRunningOcr}
                    onClick={() => void handleRunVisionOcr()}
                  >
                    {isRunningOcr ? t('study.ocrRunning') : t('study.ocrActionBtn')}
                  </button>
                )}
              </div>
            )}

            {isOcrPageApplied && (
              <div className="memory-chips">
                <span className="cap-badge">{t('study.ocrAppliedBadge')}</span>
              </div>
            )}

            <form className="tasks-launcher" onSubmit={(e) => void handleSearchInPdf(e)}>
              <input
                type="text"
                className="api-key-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('study.searchPlaceholder')}
              />
              <button type="submit" className="btn-secondary" disabled={isSearching}>
                {isSearching ? '...' : t('study.searchBtn')}
              </button>
            </form>

            {searchHits.length > 0 && (
              <div className="pdf-search-hits">
                <span>{t('study.searchHitsLabel')}</span>
                {searchHits.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`cap-badge ${p === pageNumber ? 'model-card-active' : ''}`}
                    onClick={() => setPageNumber(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}

            <div className="pdf-canvas-scroll" onMouseUp={captureSelection}>
              <div className="pdf-page-stage">
                <canvas ref={canvasRef} className="pdf-canvas" />
                <div ref={textLayerRef} className="pdf-text-layer" />
              </div>
            </div>
          </div>

          {/* Study Assistant Pane */}
          <div className="study-assistant-pane">
            {selectedText && (
              <div className="approval-card">
                <div className="approval-header">
                  <strong>{t('study.selectedPassageTitle')}</strong>
                  <button
                    type="button"
                    className="chat-error-dismiss"
                    onClick={() => setSelectedText('')}
                  >
                    <X size={14} />
                  </button>
                </div>
                <p className="api-key-desc">“{selectedText.slice(0, 320)}”</p>
              </div>
            )}

            <div className="memory-chips">
              <button
                type="button"
                className={`cap-badge ${scope === 'document' ? 'model-card-active' : ''}`}
                onClick={() => setScope('document')}
              >
                {t('study.scopeDoc')}
              </button>
              <button
                type="button"
                className={`cap-badge ${scope === 'page' ? 'model-card-active' : ''}`}
                onClick={() => setScope('page')}
              >
                {t('study.scopePage')}
              </button>
            </div>

            <div className="study-actions-row">
              <button
                type="button"
                className="btn-primary"
                disabled={isAnalyzing}
                onClick={() => void handleStudyAction('explain')}
              >
                <Sparkles size={13} aria-hidden="true" /> {t('study.explainBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isAnalyzing}
                onClick={() => void handleStudyAction('summarize')}
              >
                {t('study.summarizeBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isAnalyzing}
                onClick={() => void handleStudyAction('quiz')}
              >
                {t('study.quizBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isAnalyzing}
                onClick={() => void handleStudyAction('flashcards')}
              >
                {t('study.flashcardsBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isAnalyzing}
                onClick={() => void handleStudyAction('definitions')}
              >
                {t('study.definitionsBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  isSpeaking
                    ? stopSpeaking()
                    : void speakText(
                        studyAnswer || selectedText || pageText.slice(0, 1200),
                        undefined,
                        normalizeCharacterId(useChatStore.getState().petSettings.activeCharacterId)
                      )
                }
              >
                {isSpeaking ? <Square size={13} /> : <Volume2 size={13} />}{' '}
                {isSpeaking ? t('voice.stopSpeakingBtn') : t('study.readAloudBtn')}
              </button>
            </div>

            <form
              className="tasks-launcher"
              onSubmit={(e) => {
                e.preventDefault();
                void handleStudyAction('ask');
              }}
            >
              <input
                type="text"
                className="api-key-input"
                value={studyQuestion}
                onChange={(e) => setStudyQuestion(e.target.value)}
                placeholder={t('study.askPlaceholder')}
              />
              <button
                type="submit"
                className="btn-primary"
                disabled={isAnalyzing || !studyQuestion.trim()}
              >
                {t('study.askBtn')}
              </button>
            </form>

            {studyAnswer && (
              <div className="settings-info-card study-answer-box">
                <strong>{i18n.language === 'en' ? activeChar.nameEn : activeChar.nameAr}</strong>
                <p className="chat-streaming-text">{studyAnswer}</p>

                {verifiedCitations.length > 0 && (
                  <div className="pdf-search-hits">
                    <span>{t('study.citationsVerifiedLabel')}:</span>
                    {verifiedCitations.map((c) =>
                      c.inBounds ? (
                        <button
                          key={c.pageNumber}
                          type="button"
                          className={`cap-badge ${
                            c.groundedInPageText ? 'model-card-active' : 'status-badge-warn'
                          }`}
                          onClick={() => setPageNumber(c.pageNumber)}
                        >
                          {t('study.pageLabel')} {c.pageNumber}
                          {!c.groundedInPageText ? ' ?' : ''}
                        </button>
                      ) : (
                        <span key={c.pageNumber} className="cap-badge status-badge-offline">
                          {c.rawLabel} (out of range)
                        </span>
                      )
                    )}
                    {verifiedCitations.some((c) => !c.inBounds || !c.groundedInPageText) && (
                      <span className="sidebar-conv-time">{t('study.citationUnverifiedWarning')}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {quizQuestions.length > 0 && (
              <div className="tasks-list">
                {quizQuestions.map((q, qIdx) => {
                  const chosen = quizChoices[q.id];
                  const answered = chosen !== undefined;
                  return (
                    <div key={q.id} className="task-card">
                      <strong>
                        {qIdx + 1}. {q.question}
                      </strong>
                      <div className="quiz-options">
                        {q.options.map((opt, optIdx) => {
                          const isCorrect = optIdx === q.correctIndex;
                          const isSelected = chosen === optIdx;
                          let cls = 'btn-secondary';
                          if (answered && isCorrect) cls = 'btn-primary';
                          else if (answered && isSelected && !isCorrect) cls = 'btn-danger';

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              className={cls}
                              onClick={() =>
                                handleSelectQuizOption(q.id, optIdx, q.correctIndex)
                              }
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {answered && (
                        <p className="api-key-desc">
                          {q.explanation} {q.pageReference ? `(${q.pageReference})` : ''}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bookmarks & Page Notes */}
            <div className="settings-info-card">
              <h5>{t('study.bookmarksTitle')}</h5>
              {bookmarks.length === 0 ? (
                <p className="sidebar-conv-time">{t('study.noBookmarks')}</p>
              ) : (
                <div className="pdf-search-hits">
                  {bookmarks.map((bm) => (
                    <span key={bm.id} className="bookmark-chip">
                      <button
                        type="button"
                        className="cap-badge"
                        onClick={() => setPageNumber(bm.pageNumber)}
                      >
                        {bm.label}
                      </button>
                      <button
                        type="button"
                        className="chat-error-dismiss"
                        onClick={() =>
                          void removeStudyBookmark(bm.id).then(() => loadDocMetadata(docKey))
                        }
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <h5>{t('study.notesTitle')}</h5>
              <form className="tasks-launcher" onSubmit={(e) => void handleAddNote(e)}>
                <input
                  type="text"
                  className="api-key-input"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={t('study.notePlaceholder')}
                />
                <button type="submit" className="btn-secondary" disabled={!noteInput.trim()}>
                  {t('study.saveNoteBtn')}
                </button>
              </form>
              {notes.map((n) => (
                <div key={n.id} className="root-row">
                  <div className="rollback-info">
                    <span className="cap-badge" onClick={() => setPageNumber(n.pageNumber)}>
                      {t('study.pageLabel')} {n.pageNumber}
                    </span>
                    {n.quote && <span className="sidebar-conv-time">“{n.quote.slice(0, 80)}”</span>}
                    <span>{n.note}</span>
                  </div>
                  <button
                    type="button"
                    className="chat-error-dismiss"
                    onClick={() => void removeStudyNote(n.id).then(() => loadDocMetadata(docKey))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
