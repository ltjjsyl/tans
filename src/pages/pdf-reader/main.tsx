import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as pdfjsLib from 'pdfjs-dist';
import {
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Languages,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AiAssistResult } from '../../engines/ai-assistant';
import { renderMarkdownLite } from '../../shared/markdown-lite';
import { sendRuntimeMessage } from '../../shared/messaging';
import { ChatMessage, TranslationResultItem, VocabItem } from '../../shared/types';
import '../styles/theme.css';
import { buildBilingualPdfMarkdown } from './markdown-export';
import {
  extractPdfParagraphs,
  findParagraphAtCanvasPoint,
  pdfBboxToCanvasRect,
  PdfParagraph,
  RawPdfTextItem,
} from './pdf-merger';

if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.mjs');
}

interface TranslatedParagraph extends PdfParagraph {
  translated?: string;
  loading?: boolean;
  error?: string;
}

function PdfReaderApp() {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [docTitle, setDocTitle] = useState<string>('');
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNum, setPageNum] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.25);
  const [pageBaseHeight, setPageBaseHeight] = useState<number>(792);
  const [urlInput, setUrlInput] = useState<string>('');
  const [loadingPdf, setLoadingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string>('');

  const [paragraphs, setParagraphs] = useState<TranslatedParagraph[]>([]);
  const [activeParaId, setActiveParaId] = useState<string | null>(null);
  const [translatingPage, setTranslatingPage] = useState<boolean>(false);
  const [showOriginalInPane, setShowOriginalInPane] = useState<boolean>(true);
  const [autoTranslate, setAutoTranslate] = useState<boolean>(true);

  // Quick selection lookup bar
  const [selectedText, setSelectedText] = useState<string>('');
  const [selectionTrans, setSelectionTrans] = useState<string>('');
  const [selectionLoading, setSelectionLoading] = useState<boolean>(false);
  const [selectionAi, setSelectionAi] = useState<AiAssistResult | null>(null);
  const [selectionAiLoading, setSelectionAiLoading] = useState<boolean>(false);
  const [savedToast, setSavedToast] = useState<boolean>(false);

  // Page AI Summary
  const [pageSummary, setPageSummary] = useState<AiAssistResult | null>(null);
  const [summarizingPage, setSummarizingPage] = useState<boolean>(false);

  // Page AI Chat (Contextual Q&A)
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [chatError, setChatError] = useState<AiAssistResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const highlightBoxRef = useRef<HTMLDivElement | null>(null);
  const paraCardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadPdfFromData = useCallback(async (source: Uint8Array | string, title: string) => {
    setLoadingPdf(true);
    setPdfError('');
    try {
      const loadingTask =
        typeof source === 'string'
          ? pdfjsLib.getDocument({ url: source, withCredentials: false })
          : pdfjsLib.getDocument({ data: source });
      const doc = await loadingTask.promise;
      setPdfDoc(doc);
      setDocTitle(title);
      setNumPages(doc.numPages);
      setPageNum(1);
    } catch (err) {
      setPdfError(
        `加载 PDF 失败：${err instanceof Error ? err.message : String(err)}。如果是受限在线链接，请下载后拖入本页面打开。`,
      );
    } finally {
      setLoadingPdf(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlParam = params.get('url');
    if (urlParam) {
      setUrlInput(urlParam);
      const name = urlParam.split('/').pop()?.split('?')[0] || 'Online PDF';
      loadPdfFromData(urlParam, decodeURIComponent(name));
    }
  }, [loadPdfFromData]);

  const translateParagraphs = useCallback(async (items: TranslatedParagraph[]) => {
    if (items.length === 0) return;
    setTranslatingPage(true);
    setParagraphs(items.map((p) => ({ ...p, loading: true, error: undefined })));

    try {
      const res = await sendRuntimeMessage<{
        ok: boolean;
        results?: TranslationResultItem[];
        error?: string;
      }>({
        type: 'TRANSLATE_BATCH',
        items: items.map((p) => ({ id: p.id, text: p.text, context: 'pdf' })),
      });

      if (res?.ok && Array.isArray(res.results)) {
        const byId = new Map(res.results.map((r) => [r.id, r]));
        setParagraphs(
          items.map((p) => {
            const r = byId.get(p.id);
            return {
              ...p,
              loading: false,
              translated: r?.translatedText,
              error: r?.error,
            };
          }),
        );
      } else {
        setParagraphs(
          items.map((p) => ({ ...p, loading: false, error: res?.error || '翻译失败' })),
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '翻译请求失败';
      setParagraphs(items.map((p) => ({ ...p, loading: false, error: msg })));
    } finally {
      setTranslatingPage(false);
    }
  }, []);

  // Render current page + extract paragraphs with bboxes
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        setPageBaseHeight(baseViewport.height);

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.floor(viewport.width * dpr);
            canvas.height = Math.floor(viewport.height * dpr);
            canvas.style.width = `${viewport.width}px`;
            canvas.style.height = `${viewport.height}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            if (renderTaskRef.current) {
              try {
                renderTaskRef.current.cancel();
              } catch {
                // Ignore cancel
              }
            }
            const task = page.render({ canvasContext: ctx, viewport });
            renderTaskRef.current = task;
            await task.promise.catch(() => {});
          }
        }

        const textContent = await page.getTextContent();
        if (cancelled) return;

        const rawItems = textContent.items as unknown as RawPdfTextItem[];
        const extracted = extractPdfParagraphs(rawItems, pageNum, baseViewport.width);
        setParagraphs(extracted);
        setActiveParaId(null);

        if (autoTranslate && extracted.length > 0) {
          translateParagraphs(extracted);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('[Tans PDF] Render error:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scale, autoTranslate, translateParagraphs]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') setPageNum((p) => Math.min(numPages || 1, p + 1));
      if (e.key === 'ArrowLeft') setPageNum((p) => Math.max(1, p - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [numPages]);

  // Reset per-page AI summary & chat on page change
  useEffect(() => {
    setPageSummary(null);
    setChatMessages([]);
    setChatError(null);
  }, [pageNum, docTitle]);

  // Left Canvas Click -> Highlight & scroll matching paragraph card on the right
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || paragraphs.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const hit = findParagraphAtCanvasPoint(paragraphs, clickX, clickY, pageBaseHeight, scale);
    if (hit) {
      setActiveParaId(hit.id);
      const cardEl = paraCardRefs.current.get(hit.id);
      cardEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Right Card Click -> Highlight & scroll corresponding bbox on the left PDF canvas
  const handleSelectParagraphCard = (id: string) => {
    setActiveParaId(id);
    requestAnimationFrame(() => {
      highlightBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleSummarizePage = async () => {
    if (paragraphs.length === 0) return;
    setSummarizingPage(true);
    setPageSummary(null);
    const content = paragraphs.map((p) => p.text).join('\n\n');
    const res = await sendRuntimeMessage<AiAssistResult>({
      type: 'SUMMARIZE_CONTENT',
      title: `${docTitle || 'PDF'} - 第 ${pageNum} 页`,
      content,
      sourceType: 'pdf',
    }).catch((err) => ({ ok: false, error: String(err) }) as AiAssistResult);
    setPageSummary(res);
    setSummarizingPage(false);
  };

  const handleSendChat = async (question?: string) => {
    const q = (question ?? chatInput).trim();
    if (!q || chatLoading) return;
    setChatInput('');
    setChatError(null);
    const nextHistory: ChatMessage[] = [...chatMessages, { role: 'user', content: q }];
    setChatMessages(nextHistory);
    setChatLoading(true);

    const content = paragraphs.map((p) => p.text).join('\n\n');
    const res = await sendRuntimeMessage<AiAssistResult>({
      type: 'CHAT_WITH_CONTENT',
      title: `${docTitle || 'PDF'} - 第 ${pageNum} 页`,
      content,
      sourceType: 'pdf',
      messages: nextHistory,
    }).catch((err) => ({ ok: false, error: String(err) }) as AiAssistResult);

    setChatLoading(false);
    if (res.ok && res.content) {
      setChatMessages([...nextHistory, { role: 'assistant', content: res.content }]);
    } else {
      setChatError(res);
    }
  };

  const handleExportMarkdown = async () => {
    if (paragraphs.length === 0) return;
    const vocabRes = await sendRuntimeMessage<{ ok: boolean; list?: VocabItem[] }>({
      type: 'GET_VOCAB',
    }).catch(() => ({ ok: false, list: [] }));
    const matchedVocab = (vocabRes?.list ?? []).filter(
      (v) => v.sourceTitle && docTitle && v.sourceTitle.includes(docTitle),
    );

    const md = buildBilingualPdfMarkdown({
      title: docTitle || 'PDF',
      pageNumber: pageNum,
      numPages,
      summary: pageSummary?.ok ? pageSummary.content : undefined,
      paragraphs,
      vocabItems: matchedVocab,
    });

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (docTitle || 'document').replace(/\.pdf$/i, '').replace(/[^\w\u4e00-\u9fff-]+/g, '_');
    a.href = url;
    a.download = `${safeName}-p${pageNum}-bilingual.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Selection translation inside the bilingual pane
  const handleMouseUp = async () => {
    const text = window.getSelection()?.toString().trim() ?? '';
    if (!text || text.length > 600 || text === selectedText) return;
    if (/^[\u4e00-\u9fff\s\d\p{P}]+$/u.test(text)) return;

    setSelectedText(text);
    setSelectionTrans('');
    setSelectionLoading(true);
    setSelectionAi(null);
    setSelectionAiLoading(false);
    setSavedToast(false);

    try {
      const res = await sendRuntimeMessage<{ ok: boolean; results?: TranslationResultItem[] }>({
        type: 'TRANSLATE_BATCH',
        items: [{ id: 'pdf-sel', text, context: 'selection' }],
      });
      setSelectionTrans(res?.results?.[0]?.translatedText || '翻译失败');
    } catch {
      setSelectionTrans('翻译请求失败');
    } finally {
      setSelectionLoading(false);
    }
  };

  const handleExplainSelection = async () => {
    if (!selectedText) return;
    setSelectionAiLoading(true);
    setSelectionAi(null);
    const res = await sendRuntimeMessage<AiAssistResult>({
      type: 'EXPLAIN_SENTENCE',
      text: selectedText,
    }).catch((err) => ({ ok: false, error: String(err) }) as AiAssistResult);
    setSelectionAi(res);
    setSelectionAiLoading(false);
  };

  const handleSaveSelectedVocab = async () => {
    if (!selectedText || !selectionTrans) return;
    await sendRuntimeMessage({
      type: 'SAVE_VOCAB_ITEM',
      item: {
        word: selectedText.slice(0, 120),
        translation: selectionTrans,
        sourceTitle: `PDF: ${docTitle || 'Untitled'} (P.${pageNum})`,
        sourceUrl: urlInput || undefined,
      },
    }).catch(() => {});
    setSavedToast(true);
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        loadPdfFromData(new Uint8Array(reader.result), file.name);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.toLowerCase().endsWith('.pdf')) {
      handleFile(file);
    }
  };

  const activeParagraph = paragraphs.find((p) => p.id === activeParaId) || null;
  const activeCanvasRect = activeParagraph
    ? pdfBboxToCanvasRect(activeParagraph.bbox, pageBaseHeight, scale)
    : null;

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      onMouseUp={handleMouseUp}
    >
      {/* Top Toolbar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          background: '#ffffff',
          borderBottom: '1px solid var(--border)',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            译
          </span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Tans PDF 双语阅读器</div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-muted)',
                maxWidth: 260,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {docTitle || '拖入本地 PDF 或输入在线 PDF 链接'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, maxWidth: 460 }}>
          <input
            className="input"
            placeholder="输入在线 PDF URL (如 https://arxiv.org/pdf/1706.03762.pdf)"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && urlInput.trim()) {
                loadPdfFromData(urlInput.trim(), urlInput.trim().split('/').pop() || 'Online PDF');
              }
            }}
          />
          <button
            className="btn"
            onClick={() =>
              urlInput.trim() &&
              loadPdfFromData(urlInput.trim(), urlInput.trim().split('/').pop() || 'Online PDF')
            }
          >
            <Link2 size={15} /> 打开
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            style={{ display: 'none' }}
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
            <FileUp size={15} /> 本地 PDF
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {pdfDoc && (
            <>
              <button
                className="btn"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={15} />
              </button>
              <span style={{ fontSize: 13, fontWeight: 600, minWidth: 68, textAlign: 'center' }}>
                {pageNum} / {numPages}
              </span>
              <button
                className="btn"
                disabled={pageNum >= numPages}
                onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
              >
                <ChevronRight size={15} />
              </button>
              <button
                className="btn"
                onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
              >
                <ZoomOut size={15} />
              </button>
              <button
                className="btn"
                onClick={() => setScale((s) => Math.min(2.4, +(s + 0.15).toFixed(2)))}
              >
                <ZoomIn size={15} />
              </button>
            </>
          )}
          <button
            className="btn"
            title="生词本"
            onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'vocab' })}
          >
            <BookMarked size={15} />
          </button>
          <button
            className="btn"
            title="引擎与设置"
            onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' })}
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      {!pdfDoc ? (
        <main
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 32,
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: 540,
              width: '100%',
              padding: '44px 32px',
              textAlign: 'center',
              borderStyle: 'dashed',
              borderWidth: 2,
            }}
          >
            {loadingPdf ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <Loader2 size={36} color="#2563eb" className="spin" />
                <div style={{ fontWeight: 600 }}>正在解析 PDF 文档…</div>
              </div>
            ) : (
              <>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    margin: '0 auto 16px',
                    borderRadius: 16,
                    background: 'var(--primary-soft)',
                    color: 'var(--primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <FileUp size={28} />
                </div>
                <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>拖入 PDF 文件，即刻开启双语对照阅读</h2>
                <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 13.5, lineHeight: 1.6 }}>
                  支持双栏学术论文自动重排、左右双向点击高亮联动、AI 总结/追问本页、以及一键导出双语 Markdown 笔记。
                </p>
                {pdfError && (
                  <div
                    style={{
                      marginBottom: 16,
                      padding: 10,
                      borderRadius: 8,
                      background: '#fef2f2',
                      color: '#dc2626',
                      fontSize: 12.5,
                    }}
                  >
                    {pdfError}
                  </div>
                )}
                <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
                  <FileUp size={16} /> 选择本地 PDF 文件
                </button>
              </>
            )}
          </div>
        </main>
      ) : (
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', overflow: 'hidden' }}>
          {/* Left: PDF Canvas + Bidirectional Highlight Overlay */}
          <section
            style={{
              overflow: 'auto',
              background: '#e2e8f0',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-start',
              padding: 20,
              borderRight: '1px solid var(--border)',
            }}
          >
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                title="点击原文任意段落可定位右侧译文"
                style={{
                  background: '#fff',
                  boxShadow: '0 8px 30px rgba(15, 23, 42, 0.16)',
                  borderRadius: 4,
                  cursor: 'pointer',
                  display: 'block',
                }}
              />
              {activeCanvasRect && (
                <div
                  ref={highlightBoxRef}
                  style={{
                    position: 'absolute',
                    left: `${activeCanvasRect.left}px`,
                    top: `${activeCanvasRect.top}px`,
                    width: `${activeCanvasRect.width}px`,
                    height: `${activeCanvasRect.height}px`,
                    background: 'rgba(37, 99, 235, 0.14)',
                    border: '2px solid rgba(37, 99, 235, 0.78)',
                    borderRadius: 4,
                    pointerEvents: 'none',
                    boxShadow: '0 0 0 3px rgba(37, 99, 235, 0.12)',
                    transition: 'all 0.15s ease',
                  }}
                />
              )}
            </div>
          </section>

          {/* Right: Bilingual Translation + AI Summary + AI Chat Pane */}
          <section
            style={{
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              background: '#ffffff',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderBottom: '1px solid var(--border)',
                background: '#f8fafc',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Languages size={16} color="#2563eb" />
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                  第 {pageNum} 页（{paragraphs.length} 段）
                </span>
                {translatingPage && <span className="badge">翻译中…</span>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={showOriginalInPane}
                    onChange={(e) => setShowOriginalInPane(e.target.checked)}
                  />
                  原文
                </label>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoTranslate}
                    onChange={(e) => setAutoTranslate(e.target.checked)}
                  />
                  自动译
                </label>
                <button
                  className="btn"
                  style={{ padding: '5px 9px', fontSize: 12, background: '#f5f3ff', borderColor: '#ddd6fe', color: '#5b21b6' }}
                  disabled={summarizingPage || paragraphs.length === 0}
                  onClick={handleSummarizePage}
                >
                  <Sparkles size={13} /> {summarizingPage ? '总结中…' : 'AI 总结'}
                </button>
                <button
                  className="btn"
                  style={{
                    padding: '5px 9px',
                    fontSize: 12,
                    background: chatOpen ? '#0284c7' : '#f0f9ff',
                    borderColor: chatOpen ? '#0284c7' : '#bae6fd',
                    color: chatOpen ? '#ffffff' : '#0369a1',
                  }}
                  disabled={paragraphs.length === 0}
                  onClick={() => setChatOpen((v) => !v)}
                >
                  <MessageSquare size={13} /> AI 追问
                </button>
                <button
                  className="btn"
                  style={{ padding: '5px 9px', fontSize: 12 }}
                  disabled={paragraphs.length === 0}
                  onClick={handleExportMarkdown}
                  title="导出本页双语对照笔记 (.md)"
                >
                  <Download size={13} /> 导出 MD
                </button>
                <button
                  className="btn"
                  style={{ padding: '5px 9px', fontSize: 12 }}
                  disabled={translatingPage || paragraphs.length === 0}
                  onClick={() => translateParagraphs(paragraphs)}
                >
                  <RefreshCw size={13} /> 重译
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Collapsible AI Page Summary Card */}
              {(summarizingPage || pageSummary) && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: pageSummary && !pageSummary.ok ? '#fff7ed' : '#f5f3ff',
                    border: `1px solid ${pageSummary && !pageSummary.ok ? '#fed7aa' : '#ddd6fe'}`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13, color: '#5b21b6', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={14} /> AI 第 {pageNum} 页要点总结
                    </span>
                    <button
                      className="btn"
                      style={{ padding: '2px 8px', fontSize: 11.5 }}
                      onClick={() => setPageSummary(null)}
                    >
                      收起
                    </button>
                  </div>
                  {summarizingPage ? (
                    <div style={{ fontSize: 13, color: '#64748b' }}>正在提炼本页核心要点…</div>
                  ) : pageSummary?.ok && pageSummary.content ? (
                    <div
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdownLite(pageSummary.content),
                      }}
                    />
                  ) : (
                    <div style={{ fontSize: 12.5, color: '#9a3412' }}>
                      <div>{pageSummary?.error || '生成总结失败'}</div>
                      {pageSummary?.needsConfig && (
                        <button
                          className="btn btn-primary"
                          style={{ marginTop: 8, fontSize: 12 }}
                          onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' })}
                        >
                          前往配置大模型 (DeepSeek / Ollama)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Collapsible AI Contextual Chat Card */}
              {chatOpen && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: '#f0f9ff',
                    border: '1px solid #bae6fd',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: '#0369a1', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <MessageSquare size={14} /> AI 追问第 {pageNum} 页内容
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {chatMessages.length > 0 && (
                        <button
                          className="btn"
                          style={{ padding: '2px 8px', fontSize: 11.5 }}
                          onClick={() => {
                            setChatMessages([]);
                            setChatError(null);
                          }}
                        >
                          清空
                        </button>
                      )}
                      <button
                        className="btn"
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        onClick={() => setChatOpen(false)}
                      >
                        收起
                      </button>
                    </div>
                  </div>

                  {chatMessages.length === 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {['用通俗的话解释本页核心方法', '本页公式/指标在衡量什么？', '列出本页前置知识'].map(
                        (q) => (
                          <button
                            key={q}
                            className="btn"
                            style={{ padding: '4px 9px', fontSize: 11.5, borderRadius: 999 }}
                            onClick={() => handleSendChat(q)}
                          >
                            {q}
                          </button>
                        ),
                      )}
                    </div>
                  )}

                  {chatMessages.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
                      {chatMessages.map((m, i) => (
                        <div
                          key={i}
                          style={{
                            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                            maxWidth: '92%',
                            padding: '7px 11px',
                            borderRadius: 10,
                            fontSize: 12.5,
                            lineHeight: 1.6,
                            background: m.role === 'user' ? '#2563eb' : '#ffffff',
                            color: m.role === 'user' ? '#ffffff' : '#0f172a',
                            border: m.role === 'user' ? 'none' : '1px solid #e2e8f0',
                          }}
                        >
                          {m.role === 'user' ? (
                            m.content
                          ) : (
                            <div
                              dangerouslySetInnerHTML={{ __html: renderMarkdownLite(m.content) }}
                            />
                          )}
                        </div>
                      ))}
                      {chatLoading && (
                        <div style={{ fontSize: 12.5, color: '#0369a1' }}>✨ 思考中…</div>
                      )}
                    </div>
                  )}

                  {chatError && (
                    <div style={{ fontSize: 12, color: '#9a3412' }}>
                      {chatError.error}
                      {chatError.needsConfig && (
                        <button
                          className="btn btn-primary"
                          style={{ marginLeft: 8, padding: '2px 8px', fontSize: 11.5 }}
                          onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' })}
                        >
                          去配置大模型
                        </button>
                      )}
                    </div>
                  )}

                  <form
                    style={{ display: 'flex', gap: 6 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendChat();
                    }}
                  >
                    <input
                      className="input"
                      style={{ fontSize: 12.5, padding: '6px 10px' }}
                      placeholder="针对本页任意公式、图表或段落提问…"
                      value={chatInput}
                      disabled={chatLoading}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={chatLoading || !chatInput.trim()}
                    >
                      <Send size={14} />
                    </button>
                  </form>
                </div>
              )}

              {paragraphs.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: 40, fontSize: 13.5 }}>
                  当前页面未检测到可选文本层（可能是纯扫描图片型 PDF；可用快捷键 Alt+S 框选截图翻译）。
                </div>
              ) : (
                paragraphs.map((p) => {
                  const isActive = p.id === activeParaId;
                  return (
                    <article
                      key={p.id}
                      ref={(el) => {
                        if (el) paraCardRefs.current.set(p.id, el);
                        else paraCardRefs.current.delete(p.id);
                      }}
                      onClick={() => handleSelectParagraphCard(p.id)}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: isActive ? '1.5px solid #2563eb' : '1px solid var(--border)',
                        background: isActive ? '#eff6ff' : p.isHeading ? '#f8fafc' : '#ffffff',
                        cursor: 'pointer',
                        transition: 'border-color 0.15s ease, background 0.15s ease',
                      }}
                    >
                      {showOriginalInPane && (
                        <div
                          style={{
                            fontSize: p.isHeading ? 15 : 13.5,
                            fontWeight: p.isHeading ? 700 : 400,
                            color: '#475569',
                            lineHeight: 1.65,
                            marginBottom: 8,
                          }}
                        >
                          {p.text}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: p.isHeading ? 16 : 14.5,
                          fontWeight: p.isHeading ? 700 : 500,
                          color: p.error ? '#dc2626' : '#0f172a',
                          lineHeight: 1.7,
                          paddingLeft: showOriginalInPane ? 10 : 0,
                          borderLeft: showOriginalInPane ? '3px solid #3b82f6' : 'none',
                        }}
                      >
                        {p.loading
                          ? '正在翻译…'
                          : p.translated || (p.error ? `翻译失败：${p.error}` : '点击右上角“重译”开始翻译')}
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Bottom Quick Selection Lookup & AI Breakdown Bar */}
            {selectedText && (
              <div
                style={{
                  padding: '10px 16px',
                  borderTop: '1px solid var(--border)',
                  background: '#eff6ff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  maxHeight: '45%',
                  overflowY: 'auto',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12,
                        color: '#475569',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      划词：{selectedText}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0f172a' }}>
                      {selectionLoading ? '翻译中…' : selectionTrans}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      className="btn"
                      style={{ background: '#ede9fe', borderColor: '#c4b5fd', color: '#5b21b6' }}
                      disabled={selectionAiLoading}
                      onClick={handleExplainSelection}
                    >
                      <Sparkles size={14} /> {selectionAiLoading ? '拆解中…' : 'AI 拆解长难句'}
                    </button>
                    <button
                      className="btn btn-primary"
                      disabled={selectionLoading || !selectionTrans || savedToast}
                      onClick={handleSaveSelectedVocab}
                    >
                      {savedToast ? '已收藏 ✓' : '+ 收藏生词'}
                    </button>
                    <button className="btn" onClick={() => setSelectedText('')}>
                      关闭
                    </button>
                  </div>
                </div>

                {(selectionAiLoading || selectionAi) && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: selectionAi && !selectionAi.ok ? '#fff7ed' : '#ffffff',
                      border: `1px solid ${selectionAi && !selectionAi.ok ? '#fed7aa' : '#ddd6fe'}`,
                    }}
                  >
                    {selectionAiLoading ? (
                      <div style={{ fontSize: 12.5, color: '#64748b' }}>正在拆解句子骨架与术语…</div>
                    ) : selectionAi?.ok && selectionAi.content ? (
                      <div
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdownLite(selectionAi.content),
                        }}
                      />
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#9a3412' }}>
                        <span>{selectionAi?.error || 'AI 拆解失败'}</span>
                        {selectionAi?.needsConfig && (
                          <button
                            className="btn btn-primary"
                            style={{ marginLeft: 10, padding: '3px 8px', fontSize: 11.5 }}
                            onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' })}
                          >
                            去配置大模型
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<PdfReaderApp />);
