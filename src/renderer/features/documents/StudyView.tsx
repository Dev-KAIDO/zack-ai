/**
 * Built-in PDF Viewer & Context-Aware Study Workspace.
 *
 * Implements Master Plan v3.0 (§4.3 & §13.2):
 *  - Local PDF rendering via `pdfjs-dist` with zoom, page navigation, text selection,
 *    in-document search, persistent bookmarks, and annotations (Dexie v2)
 *  - Explicit document/page/selection context sent to AI with mandatory page citations
 *  - Summaries, explanations, interactive self-check quizzes, and read-aloud support
 *  - Character reactions tied to actual study progress
 *
 * @module renderer/features/documents/StudyView
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { buildCharacterSystemPrompt, getCharacterProfile } from '../../../shared/characters/catalog';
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
import { useVoiceStore } from '../../stores/voice-store';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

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

export default function StudyView() {
  const { t, i18n } = useTranslation();
  const {
    hasConfiguredProvider,
    hasLocalProvider,
    routingMode,
    isOnline,
    selectedProviderId,
    selectedModelId,
    petSettings,
  } = useChatStore();
  const { speakText, isSpeaking, stopSpeaking } = useVoiceStore();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [docKey, setDocKey] = useState('');
  const [docName, setDocName] = useState('');
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1.25);

  const [pageText, setPageText] = useState('');
  const [selectedText, setSelectedText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<number[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [bookmarks, setBookmarks] = useState<StudyBookmark[]>([]);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [noteInput, setNoteInput] = useState('');

  const [studyQuestion, setStudyQuestion] = useState('');
  const [studyAnswer, setStudyAnswer] = useState('');
  const [quizQuestions, setQuizQuestions] = useState<StudyQuizQuestion[]>([]);
  const [quizChoices, setQuizChoices] = useState<Record<string, number>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeChar = getCharacterProfile(petSettings.activeCharacterId);
  const allowProactiveReaction =
    petSettings.visible && !petSettings.muted && petSettings.mode !== 'quiet' && petSettings.mode !== 'hidden';

  const loadDocMetadata = useCallback(async (key: string) => {
    const [bms, nts] = await Promise.all([getBookmarksForDoc(key), getNotesForDoc(key)]);
    setBookmarks(bms);
    setNotes(nts);
  }, []);

  const handleOpenPdf = async () => {
    setError(null);
    try {
      const picked = await window.electronAPI.docs.pickPdf();
      if (!picked) return;

      const bytes = base64ToUint8Array(picked.dataBase64);
      const loadingTask = getDocument({ data: bytes });
      const doc = await loadingTask.promise;

      const key = `${picked.filePath}::${picked.byteLength}`;
      setPdfDoc(doc);
      setDocKey(key);
      setDocName(picked.fileName);
      setNumPages(doc.numPages);
      setPageNumber(1);
      setSelectedText('');
      setSearchHits([]);
      setStudyAnswer('');
      setQuizQuestions([]);
      setQuizChoices({});
      await loadDocMetadata(key);

      if (allowProactiveReaction) {
        window.electronAPI.chat.updateMood('curious');
        window.electronAPI.chat.showBubble(
          i18n.language === 'en'
            ? `${activeChar.emoji} Opened ${picked.fileName}!`
            : `${activeChar.emoji} فتحت ${picked.fileName}!`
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

        // Extract text & populate transparent selectable TextLayer
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const extracted = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        setPageText(extracted);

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
  }, [pdfDoc, pageNumber, zoom, t]);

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
      setSearchHits(hits);
      if (hits.length > 0) {
        setPageNumber(hits[0]);
      }
    } finally {
      setIsSearching(false);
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

  const runStudyAI = (
    promptText: string,
    mode: 'explain' | 'summarize' | 'quiz' | 'ask'
  ): Promise<string> => {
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
      });

      const systemPrompt = `${charSys}

You are assisting the user in studying the PDF "${docName}" (currently on page ${pageNumber} of ${numPages}).
Always cite the exact page number (e.g., [ص ${pageNumber}] or [Page ${pageNumber}]) in your answers so the user can verify the source.`;

      const contextBlock = [
        `Document: ${docName} | Page: ${pageNumber}/${numPages}`,
        selectedText ? `Selected Passage:\n"""\n${selectedText.slice(0, 2000)}\n"""` : '',
        pageText ? `Current Page Extracted Text:\n"""\n${pageText.slice(0, 5000)}\n"""` : '(No extractable text on this page)',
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

  const handleStudyAction = async (mode: 'explain' | 'summarize' | 'quiz' | 'ask') => {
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
            ? 'Explain the selected passage clearly with an example and cite the page number.'
            : 'اشرح النص المحدد بوضوح مع مثال، واذكر رقم الصفحة.'
          : isEn
            ? 'Explain the main concepts on this page clearly and cite the page number.'
            : 'اشرح الأفكار الأساسية في هذه الصفحة بوضوح مع ذكر رقم الصفحة.';
        const ans = await runStudyAI(prompt, 'explain');
        setStudyAnswer(ans);
        window.electronAPI.chat.updateMood('happy');
      } else if (mode === 'summarize') {
        const prompt = isEn
          ? 'Summarize this page into concise bullet points with page citation.'
          : 'لخّص هذه الصفحة في نقاط مركزة مع توثيق رقم الصفحة.';
        const ans = await runStudyAI(prompt, 'summarize');
        setStudyAnswer(ans);
        if (allowProactiveReaction) {
          window.electronAPI.chat.updateMood('happy');
          window.electronAPI.chat.showBubble(
            isEn ? `${activeChar.emoji} Page ${pageNumber} summarized!` : `${activeChar.emoji} تم تلخيص ص ${pageNumber}!`
          );
        }
      } else if (mode === 'ask') {
        if (!studyQuestion.trim()) return;
        const ans = await runStudyAI(studyQuestion.trim(), 'ask');
        setStudyAnswer(ans);
        window.electronAPI.chat.updateMood('happy');
      } else if (mode === 'quiz') {
        const prompt = isEn
          ? `Generate 3 multiple-choice revision questions strictly based on page ${pageNumber}. Return ONLY JSON: { "questions": [ { "question": "...", "options": ["A","B","C","D"], "correctIndex": 0, "explanation": "...", "pageReference": "Page ${pageNumber}" } ] }`
          : `أنشئ 3 أسئلة اختيار من متعدد للمراجعة اعتماداً على محتوى الصفحة ${pageNumber} فقط. أعد JSON فقط بالشكل: { "questions": [ { "question": "...", "options": ["أ","ب","ج","د"], "correctIndex": 0, "explanation": "...", "pageReference": "ص ${pageNumber}" } ] }`;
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
        window.electronAPI.chat.showBubble(
          i18n.language === 'en' ? `${activeChar.emoji} Correct!` : `${activeChar.emoji} إجابة صحيحة!`
        );
      } else {
        window.electronAPI.chat.updateMood('curious');
      }
    }
  };

  const isBookmarked = bookmarks.some((b) => b.pageNumber === pageNumber);

  return (
    <div className="study-view">
      <div className="tasks-header">
        <div>
          <h2>{t('study.title')}</h2>
          <p className="api-key-desc">{t('study.subtitle')}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void handleOpenPdf()}>
          {t('study.openPdfBtn')}
        </button>
      </div>

      <div className="settings-feedback settings-feedback-ok">{t('study.externalNotice')}</div>

      {error && (
        <div className="chat-error">
          <span>⚠️ {error}</span>
          <button type="button" className="chat-error-dismiss" onClick={() => setError(null)}>
            {t('chat.dismissError')}
          </button>
        </div>
      )}

      {!pdfDoc ? (
        <div className="settings-info-card">
          <p className="api-key-desc">{t('study.emptyState')}</p>
        </div>
      ) : (
        <div className="study-split">
          {/* Left/Main PDF Reader */}
          <div className="study-reader-pane">
            <div className="pdf-toolbar">
              <div className="pdf-nav-group">
                <strong className="source-name" title={docName}>
                  📄 {docName}
                </strong>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={pageNumber <= 1}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                >
                  ◀
                </button>
                <span className="cap-badge" dir="ltr">
                  {pageNumber} / {numPages}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={pageNumber >= numPages}
                  onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
                >
                  ▶
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void handleToggleBookmark()}
                  title={t('study.bookmarkBtn')}
                >
                  {isBookmarked ? '🔖' : '📑'}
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

          {/* Right/Side Study Companion Pane */}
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
                    ×
                  </button>
                </div>
                <p className="api-key-desc">“{selectedText.slice(0, 320)}”</p>
              </div>
            )}

            <div className="study-actions-row">
              <button
                type="button"
                className="btn-primary"
                disabled={isAnalyzing}
                onClick={() => void handleStudyAction('explain')}
              >
                {t('study.explainBtn')}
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
                onClick={() =>
                  isSpeaking
                    ? stopSpeaking()
                    : void speakText(studyAnswer || selectedText || pageText.slice(0, 800))
                }
              >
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
                <strong>
                  {activeChar.emoji}{' '}
                  {i18n.language === 'en' ? activeChar.nameEn : activeChar.nameAr}
                </strong>
                <p className="chat-streaming-text">{studyAnswer}</p>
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
                        ×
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
                    ×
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
