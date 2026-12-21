import { AiAssistResult } from '../engines/ai-assistant';
import { renderMarkdownLite } from '../shared/markdown-lite';
import { sendRuntimeMessage } from '../shared/messaging';
import { DictionaryEntry, TansSettings, TranslationResultItem } from '../shared/types';

export class SelectionTranslator {
  private settings: TansSettings;
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private triggerBtn: HTMLButtonElement;
  private card: HTMLDivElement;
  private currentText = '';
  private currentTranslation = '';
  private currentPhonetic = '';
  private currentDefinition = '';
  private currentContext = '';

  constructor(settings: TansSettings) {
    this.settings = settings;
    this.host = document.createElement('div');
    this.host.setAttribute('data-tans-ui', 'selection');
    this.host.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;pointer-events:none;';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }
      .trigger {
        position: fixed;
        display: none;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        border-radius: 9px;
        border: 1px solid rgba(59,130,246,0.35);
        background: #ffffff;
        color: #2563eb;
        font-weight: 700;
        font-size: 13px;
        box-shadow: 0 4px 14px rgba(15, 23, 42, 0.16);
        cursor: pointer;
        pointer-events: auto;
        transition: transform 0.12s ease, background 0.12s ease;
      }
      .trigger:hover { transform: scale(1.07); background: #eff6ff; }
      .card {
        position: fixed;
        display: none;
        width: 380px;
        max-width: calc(100vw - 24px);
        background: #ffffff;
        color: #0f172a;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
        pointer-events: auto;
        overflow: hidden;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 12px;
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
        font-size: 12px;
        color: #475569;
      }
      .brand { font-weight: 700; color: #2563eb; display: flex; align-items: center; gap: 6px; }
      .badge { font-size: 10px; padding: 1px 6px; border-radius: 999px; background: #dbeafe; color: #1d4ed8; font-weight: 600; }
      .close-btn { border: none; background: transparent; cursor: pointer; color: #64748b; font-size: 16px; line-height: 1; padding: 2px 4px; }
      .close-btn:hover { color: #0f172a; }
      .body { padding: 12px; max-height: 380px; overflow-y: auto; }
      .source { font-size: 12.5px; color: #64748b; margin-bottom: 8px; line-height: 1.5; word-break: break-word; }
      .phonetic-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12px; color: #475569; }
      .audio-btn { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 6px; padding: 2px 7px; font-size: 11px; cursor: pointer; color: #334155; }
      .audio-btn:hover { background: #e2e8f0; }
      .result { font-size: 14.5px; line-height: 1.6; color: #0f172a; font-weight: 500; word-break: break-word; }
      .defs { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #e2e8f0; font-size: 12px; color: #475569; line-height: 1.5; }
      .pos { font-style: italic; color: #2563eb; font-weight: 600; margin-right: 4px; }
      .ai-box {
        margin-top: 10px;
        padding: 10px 12px;
        border-radius: 9px;
        background: #f5f3ff;
        border: 1px solid #ddd6fe;
        font-size: 12.5px;
        line-height: 1.6;
        color: #1e293b;
      }
      .ai-title { font-weight: 700; color: #6d28d9; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; font-size: 12px; }
      .tans-md-h { margin: 8px 0 4px; font-size: 12.5px; font-weight: 700; color: #4c1d95; }
      .tans-md-h:first-child { margin-top: 0; }
      .tans-md-p { margin: 4px 0; }
      .tans-md-ul { margin: 4px 0; padding-left: 16px; }
      .tans-md-ul li { margin: 3px 0; }
      .tans-md-code { background: rgba(99, 102, 241, 0.12); padding: 1px 4px; border-radius: 4px; font-family: ui-monospace, monospace; font-size: 11.5px; }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px;
        background: #f8fafc;
        border-top: 1px solid #e2e8f0;
        gap: 6px;
        flex-wrap: wrap;
      }
      .footer-left { display: flex; gap: 6px; }
      .btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e293b;
        border-radius: 7px;
        padding: 5px 9px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.12s ease;
      }
      .btn:hover:not(:disabled) { background: #f1f5f9; }
      .btn:disabled { opacity: 0.55; cursor: not-allowed; }
      .btn-ai { background: #ede9fe; border-color: #c4b5fd; color: #5b21b6; }
      .btn-ai:hover:not(:disabled) { background: #ddd6fe; }
      .btn-primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
      .btn-primary:hover:not(:disabled) { background: #1d4ed8; }
      .btn-saved { background: #10b981; border-color: #10b981; color: #ffffff; }
    `;
    this.shadow.appendChild(style);

    this.triggerBtn = document.createElement('button');
    this.triggerBtn.className = 'trigger';
    this.triggerBtn.title = 'Tans 翻译选中内容';
    this.triggerBtn.textContent = '译';
    this.shadow.appendChild(this.triggerBtn);

    this.card = document.createElement('div');
    this.card.className = 'card';
    this.shadow.appendChild(this.card);

    document.documentElement.appendChild(this.host);
    this.bindEvents();
  }

  updateSettings(settings: TansSettings): void {
    this.settings = settings;
    if (!settings.enableSelectionPopup) {
      this.hideAll();
    }
  }

  private bindEvents(): void {
    this.triggerBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    this.triggerBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = this.triggerBtn.getBoundingClientRect();
      this.triggerBtn.style.display = 'none';
      this.openCard(this.currentText, rect.left, rect.bottom + 6, false);
    });

    document.addEventListener('mouseup', (e) => {
      if (!this.settings.enableSelectionPopup) return;
      if (this.host.contains(e.target as Node)) return;

      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim() ?? '';
        if (!text || text.length > 1500) {
          this.hideTrigger();
          return;
        }
        if (
          (this.settings.targetLang === 'zh-CN' || this.settings.targetLang === 'zh-TW') &&
          /^[\u4e00-\u9fff\s\d\p{P}]+$/u.test(text)
        ) {
          this.hideTrigger();
          return;
        }

        const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
        const rect = range?.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) return;

        this.currentText = text;
        this.currentContext = this.extractSentenceContext(sel);

        const x = Math.min(window.innerWidth - 44, Math.max(12, rect.right + 4));
        const y = Math.min(window.innerHeight - 44, Math.max(12, rect.bottom + 6));

        if (this.settings.selectionTrigger === 'instant') {
          this.openCard(text, rect.left, rect.bottom + 8, false);
        } else {
          this.triggerBtn.style.left = `${x}px`;
          this.triggerBtn.style.top = `${y}px`;
          this.triggerBtn.style.display = 'flex';
        }
      }, 20);
    });

    document.addEventListener('mousedown', (e) => {
      if (this.host.contains(e.target as Node)) return;
      this.hideAll();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.hideAll();
    });
  }

  private extractSentenceContext(sel: Selection | null): string {
    const anchor = sel?.anchorNode?.textContent ?? '';
    const clean = anchor.replace(/\s+/g, ' ').trim();
    if (clean.length <= 240) return clean;
    const idx = clean.indexOf(this.currentText);
    if (idx < 0) return clean.slice(0, 220);
    const start = Math.max(0, idx - 80);
    const end = Math.min(clean.length, idx + this.currentText.length + 100);
    return clean.slice(start, end);
  }

  showManual(text: string): void {
    this.currentText = text.trim();
    this.currentContext = '';
    this.openCard(this.currentText, window.innerWidth / 2 - 190, 76, false);
  }

  showExplain(text: string): void {
    this.currentText = text.trim();
    this.currentContext = '';
    this.openCard(this.currentText, window.innerWidth / 2 - 190, 76, true);
  }

  private hideTrigger(): void {
    this.triggerBtn.style.display = 'none';
  }

  private hideAll(): void {
    this.triggerBtn.style.display = 'none';
    this.card.style.display = 'none';
  }

  private async openCard(
    text: string,
    rawX: number,
    rawY: number,
    autoExplain: boolean,
  ): Promise<void> {
    this.currentTranslation = '';
    this.currentPhonetic = '';
    this.currentDefinition = '';

    const left = Math.min(window.innerWidth - 396, Math.max(12, rawX));
    const top = Math.min(window.innerHeight - 320, Math.max(12, rawY));
    this.card.style.left = `${left}px`;
    this.card.style.top = `${top}px`;
    this.card.style.display = 'block';

    this.renderCard({ loading: true, text, aiLoading: autoExplain });

    const isSingleWord = /^[a-zA-Z][a-zA-Z-]{1,35}$/.test(text);

    const [transRes, dictRes] = await Promise.all([
      sendRuntimeMessage<{ ok: boolean; results?: TranslationResultItem[]; error?: string }>({
        type: 'TRANSLATE_BATCH',
        items: [{ id: 'sel', text, context: 'selection' }],
      }).catch((e) => ({ ok: false, error: String(e), results: undefined })),
      isSingleWord
        ? sendRuntimeMessage<{ ok: boolean; entry?: DictionaryEntry | null }>({
            type: 'LOOKUP_WORD',
            word: text,
          }).catch(() => ({ ok: false, entry: null }))
        : Promise.resolve({ ok: true, entry: null }),
    ]);

    const translated = transRes?.results?.[0]?.translatedText ?? '';
    const engine = transRes?.results?.[0]?.engine ?? this.settings.engine;
    const error = transRes?.results?.[0]?.error || (!transRes?.ok ? transRes?.error : undefined);
    const entry = dictRes?.entry ?? null;

    this.currentTranslation = translated;
    this.currentPhonetic = entry?.phonetic ?? '';
    this.currentDefinition =
      entry?.meanings
        ?.slice(0, 2)
        .map((m) => `${m.partOfSpeech}: ${m.definitions[0] ?? ''}`)
        .join('; ') ?? '';

    const baseState = {
      loading: false,
      text,
      translated,
      engine,
      error,
      entry,
    };

    if (autoExplain) {
      this.renderCard({ ...baseState, aiLoading: true });
      const aiRes = await sendRuntimeMessage<AiAssistResult>({
        type: 'EXPLAIN_SENTENCE',
        text,
        context: this.currentContext || undefined,
      }).catch((e) => ({ ok: false, error: String(e) }) as AiAssistResult);
      this.renderCard({ ...baseState, aiLoading: false, aiResult: aiRes });
    } else {
      this.renderCard(baseState);
    }
  }

  private renderCard(state: {
    loading: boolean;
    text: string;
    translated?: string;
    engine?: string;
    error?: string;
    entry?: DictionaryEntry | null;
    aiLoading?: boolean;
    aiResult?: AiAssistResult;
  }): void {
    const escapedSource = this.escapeHtml(state.text.slice(0, 320));
    const escapedTrans = this.escapeHtml(state.translated || '');

    let phoneticHtml = '';
    if (state.entry?.phonetic || state.entry?.audioUrl) {
      phoneticHtml = `
        <div class="phonetic-row">
          ${state.entry.phonetic ? `<span>${this.escapeHtml(state.entry.phonetic)}</span>` : ''}
          ${state.entry.audioUrl ? `<button class="audio-btn" id="tans-audio">🔊 发音</button>` : ''}
        </div>
      `;
    }

    let defsHtml = '';
    if (state.entry?.meanings?.length) {
      defsHtml = `<div class="defs">${state.entry.meanings
        .map(
          (m) =>
            `<div><span class="pos">${this.escapeHtml(m.partOfSpeech)}</span>${this.escapeHtml(
              m.definitions[0] ?? '',
            )}</div>`,
        )
        .join('')}</div>`;
    }

    let aiHtml = '';
    if (state.aiLoading) {
      aiHtml = `
        <div class="ai-box">
          <div class="ai-title"><span>✨ AI 长难句精讲</span></div>
          <div>正在拆解句子结构与技术术语…</div>
        </div>
      `;
    } else if (state.aiResult) {
      if (state.aiResult.ok && state.aiResult.content) {
        aiHtml = `
          <div class="ai-box">
            <div class="ai-title">
              <span>✨ AI 长难句精讲</span>
              ${state.aiResult.model ? `<span style="font-weight:500;opacity:0.75">${this.escapeHtml(state.aiResult.model)}</span>` : ''}
            </div>
            <div>${renderMarkdownLite(state.aiResult.content)}</div>
          </div>
        `;
      } else {
        aiHtml = `
          <div class="ai-box" style="background:#fff7ed;border-color:#fed7aa;color:#9a3412;">
            <div style="margin-bottom:${state.aiResult.needsConfig ? '8px' : '0'}">${this.escapeHtml(
              state.aiResult.error || 'AI 拆解失败',
            )}</div>
            ${
              state.aiResult.needsConfig
                ? `<button class="btn btn-primary" id="tans-open-opt">前往配置大模型 (DeepSeek / Ollama)</button>`
                : ''
            }
          </div>
        `;
      }
    }

    this.card.innerHTML = `
      <div class="header">
        <div class="brand">
          <span>Tans 译</span>
          ${state.engine ? `<span class="badge">${this.escapeHtml(state.engine)}</span>` : ''}
        </div>
        <button class="close-btn" id="tans-close" title="关闭">×</button>
      </div>
      <div class="body">
        <div class="source">${escapedSource}</div>
        ${phoneticHtml}
        <div class="result">${
          state.loading
            ? '正在翻译…'
            : state.error && !state.translated
              ? `<span style="color:#dc2626">${this.escapeHtml(state.error)}</span>`
              : escapedTrans
        }</div>
        ${defsHtml}
        ${aiHtml}
      </div>
      <div class="footer">
        <div class="footer-left">
          <button class="btn" id="tans-copy">复制译文</button>
          <button class="btn btn-ai" id="tans-explain" ${state.aiLoading ? 'disabled' : ''}>✨ AI 拆解长难句</button>
        </div>
        <button class="btn btn-primary" id="tans-save" ${state.loading || !state.translated ? 'disabled' : ''}>+ 生词本</button>
      </div>
    `;

    this.card.querySelector('#tans-close')?.addEventListener('click', () => this.hideAll());

    this.card.querySelector('#tans-open-opt')?.addEventListener('click', () => {
      sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' }).catch(() => {});
    });

    const audioBtn = this.card.querySelector('#tans-audio');
    if (audioBtn && state.entry?.audioUrl) {
      const audioUrl = state.entry.audioUrl;
      audioBtn.addEventListener('click', () => {
        new Audio(audioUrl).play().catch(() => {});
      });
    }

    this.card.querySelector('#tans-copy')?.addEventListener('click', async (e) => {
      if (!this.currentTranslation) return;
      await navigator.clipboard.writeText(this.currentTranslation).catch(() => {});
      (e.currentTarget as HTMLButtonElement).textContent = '已复制 ✓';
    });

    this.card.querySelector('#tans-explain')?.addEventListener('click', async () => {
      this.renderCard({ ...state, aiLoading: true, aiResult: undefined });
      const aiRes = await sendRuntimeMessage<AiAssistResult>({
        type: 'EXPLAIN_SENTENCE',
        text: this.currentText,
        context: this.currentContext || undefined,
      }).catch((e) => ({ ok: false, error: String(e) }) as AiAssistResult);
      this.renderCard({ ...state, aiLoading: false, aiResult: aiRes });
    });

    this.card.querySelector('#tans-save')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      if (!this.currentText || !this.currentTranslation) return;
      btn.disabled = true;
      await sendRuntimeMessage({
        type: 'SAVE_VOCAB_ITEM',
        item: {
          word: this.currentText.slice(0, 120),
          translation: this.currentTranslation,
          phonetic: this.currentPhonetic || undefined,
          definition: this.currentDefinition || undefined,
          context: this.currentContext || undefined,
          sourceUrl: location.href,
          sourceTitle: document.title,
        },
      }).catch(() => {});
      btn.className = 'btn btn-saved';
      btn.textContent = '已收藏 ✓';
    });
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
