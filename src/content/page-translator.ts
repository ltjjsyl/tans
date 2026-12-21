import { sendRuntimeMessage } from '../shared/messaging';
import {
  BilingualStyle,
  DisplayMode,
  TansSettings,
  TranslationRequestItem,
  TranslationResultItem,
} from '../shared/types';
import { collectTranslatableBlocks, extractCleanText } from './dom-filter';

const STYLE_ELEMENT_ID = 'tans-page-style';

function getPageCss(style: BilingualStyle): string {
  const variantCss: Record<BilingualStyle, string> = {
    soft: `
      background: rgba(59, 130, 246, 0.07);
      border-left: 2.5px solid rgba(59, 130, 246, 0.55);
      padding: 4px 10px;
      border-radius: 0 6px 6px 0;
      color: inherit;
    `,
    underline: `
      border-bottom: 1.5px dashed rgba(59, 130, 246, 0.45);
      padding-bottom: 2px;
      color: inherit;
    `,
    quote: `
      border-left: 3px solid rgba(99, 102, 241, 0.6);
      padding-left: 10px;
      opacity: 0.9;
      color: inherit;
    `,
    dim: `
      opacity: 0.78;
      color: inherit;
    `,
  };

  return `
    .tans-bilingual-block {
      display: block !important;
      margin-top: 6px !important;
      margin-bottom: 2px !important;
      font-size: 0.94em !important;
      line-height: 1.65 !important;
      font-weight: 400 !important;
      letter-spacing: 0.01em !important;
      word-break: break-word !important;
      ${variantCss[style]}
    }
    .tans-bilingual-block.tans-loading {
      opacity: 0.55;
      font-style: italic;
    }
    .tans-bilingual-block.tans-error {
      color: #dc2626 !important;
      border-left-color: #dc2626 !important;
      background: rgba(220, 38, 38, 0.06) !important;
      font-size: 0.85em !important;
    }
    .tans-replace-hidden {
      display: none !important;
    }
    .tans-replace-wrapper {
      display: inline;
    }
  `;
}

export class PageTranslator {
  private settings: TansSettings;
  private active = false;
  private displayMode: DisplayMode = 'bilingual';
  private observer: IntersectionObserver | null = null;
  private mutationObserver: MutationObserver | null = null;
  private pendingQueue = new Map<HTMLElement, string>();
  private translatedElements = new Map<HTMLElement, { originalText: string; translatedText: string }>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private rescanTimer: ReturnType<typeof setTimeout> | null = null;
  private totalBlocks = 0;
  private onStateChange?: () => void;

  constructor(settings: TansSettings, onStateChange?: () => void) {
    this.settings = settings;
    this.displayMode = settings.displayMode;
    this.onStateChange = onStateChange;
  }

  updateSettings(settings: TansSettings): void {
    this.settings = settings;
    this.displayMode = settings.displayMode;
    if (this.active) {
      this.injectStyles();
      this.applyDisplayModeToAll();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  getStats(): { translatedCount: number; totalBlocks: number; displayMode: DisplayMode } {
    return {
      translatedCount: this.translatedElements.size,
      totalBlocks: this.totalBlocks,
      displayMode: this.displayMode,
    };
  }

  setDisplayMode(mode: DisplayMode): void {
    this.displayMode = mode;
    if (this.active) {
      this.applyDisplayModeToAll();
    }
    this.onStateChange?.();
  }

  toggle(overrideMode?: DisplayMode): boolean {
    if (overrideMode) {
      this.displayMode = overrideMode;
    }
    if (this.active) {
      this.stop();
    } else {
      this.start();
    }
    return this.active;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.injectStyles();
    this.setupObservers();
    this.scan(document);
    this.onStateChange?.();
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.observer?.disconnect();
    this.observer = null;
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.rescanTimer) {
      clearTimeout(this.rescanTimer);
      this.rescanTimer = null;
    }
    this.pendingQueue.clear();
    this.restoreAll();
    this.onStateChange?.();
  }

  private injectStyles(): void {
    let styleEl = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ELEMENT_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = getPageCss(this.settings.bilingualStyle);
  }

  private setupObservers(): void {
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          this.observer?.unobserve(el);
          if (this.translatedElements.has(el) || this.pendingQueue.has(el)) continue;
          const text = extractCleanText(el);
          if (!text) continue;
          this.pendingQueue.set(el, text);
          this.renderPlaceholder(el);
        }
        if (this.pendingQueue.size > 0) {
          this.scheduleFlush();
        }
      },
      { rootMargin: '450px 0px' },
    );

    this.mutationObserver = new MutationObserver((mutations) => {
      let hasNewNodes = false;
      for (const m of mutations) {
        if (m.addedNodes.length > 0) {
          for (const node of Array.from(m.addedNodes)) {
            if (
              node instanceof HTMLElement &&
              !node.hasAttribute('data-tans-block') &&
              !node.hasAttribute('data-tans-ui')
            ) {
              hasNewNodes = true;
              break;
            }
          }
        }
        if (hasNewNodes) break;
      }
      if (hasNewNodes) {
        if (this.rescanTimer) clearTimeout(this.rescanTimer);
        this.rescanTimer = setTimeout(() => this.scan(document), 600);
      }
    });

    this.mutationObserver.observe(document.body, { childList: true, subtree: true });
  }

  private scan(root: ParentNode): void {
    if (!this.active || !this.observer) return;
    const blocks = collectTranslatableBlocks(
      root,
      this.settings.targetLang,
      this.settings.skipCodeAndMath,
    );
    this.totalBlocks = Math.max(this.totalBlocks, blocks.length);
    for (const el of blocks) {
      if (el.dataset.tansObserved === '1') continue;
      el.dataset.tansObserved = '1';
      this.observer.observe(el);
    }
    this.onStateChange?.();
  }

  private scheduleFlush(): void {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flushBatch();
    }, 120);
  }

  private async flushBatch(): Promise<void> {
    if (!this.active || this.pendingQueue.size === 0) return;

    const entries = Array.from(this.pendingQueue.entries()).slice(0, 12);
    for (const [el] of entries) {
      this.pendingQueue.delete(el);
    }

    const items: TranslationRequestItem[] = entries.map(([, text], idx) => ({
      id: String(idx),
      text,
      context: 'webpage',
    }));

    try {
      const response = await sendRuntimeMessage<{
        ok: boolean;
        results?: TranslationResultItem[];
        error?: string;
      }>({
        type: 'TRANSLATE_BATCH',
        items,
      });

      if (!this.active) return;

      if (response?.ok && Array.isArray(response.results)) {
        response.results.forEach((res, idx) => {
          const entry = entries[idx];
          if (!entry) return;
          const [el, originalText] = entry;
          if (res.translatedText) {
            this.translatedElements.set(el, {
              originalText,
              translatedText: res.translatedText,
            });
            this.renderTranslation(el, res.translatedText);
          } else {
            this.renderError(el, res.error || '翻译失败');
          }
        });
      } else {
        for (const [el] of entries) {
          this.renderError(el, response?.error || '翻译服务暂时不可用');
        }
      }
    } catch (err) {
      if (!this.active) return;
      const msg = err instanceof Error ? err.message : '翻译请求失败';
      for (const [el] of entries) {
        this.renderError(el, msg);
      }
    }

    this.onStateChange?.();

    if (this.pendingQueue.size > 0 && this.active) {
      this.scheduleFlush();
    }
  }

  private getOrCreateTranslationNode(el: HTMLElement): HTMLSpanElement {
    let node = el.querySelector(':scope > span[data-tans-block="1"]') as HTMLSpanElement | null;
    if (!node) {
      node = document.createElement('span');
      node.setAttribute('data-tans-block', '1');
      node.className = 'tans-bilingual-block';
      el.appendChild(node);
    }
    return node;
  }

  private renderPlaceholder(el: HTMLElement): void {
    const node = this.getOrCreateTranslationNode(el);
    node.className = 'tans-bilingual-block tans-loading';
    node.textContent = '翻译中…';
  }

  private renderTranslation(el: HTMLElement, translatedText: string): void {
    const node = this.getOrCreateTranslationNode(el);
    node.className = 'tans-bilingual-block';
    node.textContent = translatedText;
    this.applyModeToElement(el);
  }

  private renderError(el: HTMLElement, errorText: string): void {
    const node = this.getOrCreateTranslationNode(el);
    node.className = 'tans-bilingual-block tans-error';
    node.textContent = `[Tans] ${errorText}`;
  }

  private applyModeToElement(el: HTMLElement): void {
    if (this.displayMode === 'replace') {
      // Hide original child nodes except our translation node
      for (const child of Array.from(el.childNodes)) {
        if (child instanceof HTMLElement && child.hasAttribute('data-tans-block')) {
          continue;
        }
        if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
          const span = document.createElement('span');
          span.setAttribute('data-tans-orig-wrap', '1');
          span.className = 'tans-replace-hidden';
          span.textContent = child.textContent;
          el.replaceChild(span, child);
        } else if (child instanceof HTMLElement && !child.hasAttribute('data-tans-orig-wrap')) {
          child.classList.add('tans-replace-hidden');
          child.setAttribute('data-tans-hidden-orig', '1');
        }
      }
    } else {
      this.unhideOriginalChildren(el);
    }
  }

  private unhideOriginalChildren(el: HTMLElement): void {
    for (const child of Array.from(el.children)) {
      if (child.hasAttribute('data-tans-orig-wrap')) {
        const textNode = document.createTextNode(child.textContent ?? '');
        el.replaceChild(textNode, child);
      } else if (child.hasAttribute('data-tans-hidden-orig')) {
        child.classList.remove('tans-replace-hidden');
        child.removeAttribute('data-tans-hidden-orig');
      }
    }
  }

  private applyDisplayModeToAll(): void {
    for (const el of this.translatedElements.keys()) {
      this.applyModeToElement(el);
    }
  }

  private restoreAll(): void {
    const allObserved = document.querySelectorAll('[data-tans-observed="1"]');
    allObserved.forEach((el) => {
      if (el instanceof HTMLElement) {
        this.unhideOriginalChildren(el);
        delete el.dataset.tansObserved;
      }
    });
    const injected = document.querySelectorAll('[data-tans-block="1"]');
    injected.forEach((node) => node.remove());
    this.translatedElements.clear();
    this.totalBlocks = 0;
  }
}
