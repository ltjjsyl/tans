import { sendRuntimeMessage } from '../shared/messaging';
import { DisplayMode, TansSettings } from '../shared/types';

export interface FloatingOrbCallbacks {
  onToggleTranslate: () => void;
  onSwitchMode: (mode: DisplayMode) => void;
  onSummarize: () => void;
  onChat: () => void;
  onScreenshot: () => void;
  getState: () => { active: boolean; displayMode: DisplayMode; isPdfPage: boolean };
}

export class FloatingOrb {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private root: HTMLDivElement;
  private orbBtn: HTMLButtonElement;
  private menu: HTMLDivElement;
  private pdfBanner: HTMLDivElement | null = null;
  private callbacks: FloatingOrbCallbacks;
  private visible: boolean;

  constructor(settings: TansSettings, callbacks: FloatingOrbCallbacks) {
    this.callbacks = callbacks;
    this.visible = settings.showFloatingOrb;

    this.host = document.createElement('div');
    this.host.setAttribute('data-tans-ui', 'orb');
    this.host.style.cssText = 'position:fixed;right:18px;bottom:84px;z-index:2147483645;';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif; }
      .wrap { position: relative; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
      .orb {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        border: 1.5px solid rgba(37, 99, 235, 0.25);
        background: #ffffff;
        color: #1e293b;
        font-weight: 700;
        font-size: 15px;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.18s ease;
        user-select: none;
      }
      .orb:hover { transform: translateY(-2px) scale(1.04); box-shadow: 0 10px 28px rgba(37, 99, 235, 0.26); }
      .orb.active { background: linear-gradient(135deg, #2563eb, #4f46e5); color: #ffffff; border-color: transparent; }
      .menu {
        display: none;
        flex-direction: column;
        gap: 4px;
        min-width: 156px;
        padding: 6px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.18);
      }
      .wrap:hover .menu { display: flex; }
      .item {
        border: none;
        background: transparent;
        text-align: left;
        padding: 7px 10px;
        border-radius: 8px;
        font-size: 12.5px;
        color: #334155;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .item:hover { background: #f1f5f9; color: #0f172a; }
      .pdf-banner {
        position: fixed;
        top: 16px;
        right: 16px;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        background: #0f172a;
        color: #ffffff;
        border-radius: 12px;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.3);
        font-size: 13px;
      }
      .pdf-btn {
        border: none;
        background: #2563eb;
        color: #fff;
        padding: 6px 12px;
        border-radius: 8px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .pdf-btn:hover { background: #1d4ed8; }
      .pdf-dismiss {
        border: none;
        background: transparent;
        color: #94a3b8;
        cursor: pointer;
        font-size: 16px;
      }
    `;
    this.shadow.appendChild(style);

    this.root = document.createElement('div');
    this.root.className = 'wrap';

    this.menu = document.createElement('div');
    this.menu.className = 'menu';

    this.orbBtn = document.createElement('button');
    this.orbBtn.className = 'orb';
    this.orbBtn.title = 'Tans 双语翻译 (Alt+T)';
    this.orbBtn.textContent = '译';
    this.orbBtn.addEventListener('click', () => {
      this.callbacks.onToggleTranslate();
      this.refresh();
    });

    this.root.appendChild(this.menu);
    this.root.appendChild(this.orbBtn);
    this.shadow.appendChild(this.root);

    document.documentElement.appendChild(this.host);
    this.applyVisibility();
    this.refresh();
    this.maybeRenderPdfBanner();
  }

  updateSettings(settings: TansSettings): void {
    this.visible = settings.showFloatingOrb;
    this.applyVisibility();
    this.refresh();
  }

  private applyVisibility(): void {
    this.root.style.display = this.visible ? 'flex' : 'none';
  }

  refresh(): void {
    const state = this.callbacks.getState();
    this.orbBtn.classList.toggle('active', state.active);
    this.orbBtn.textContent = state.active ? '双' : '译';

    const nextMode: DisplayMode = state.displayMode === 'bilingual' ? 'replace' : 'bilingual';
    this.menu.innerHTML = `
      <button class="item" data-act="toggle">${state.active ? '关闭页面翻译' : '开启双语翻译'} <span>Alt+T</span></button>
      <button class="item" data-act="mode">切换为${nextMode === 'bilingual' ? '双语对照' : '仅看译文'}</button>
      <button class="item" data-act="screenshot">📷 截图翻译/图表精讲 <span>Alt+S</span></button>
      <button class="item" data-act="summary">✨ AI 总结本页要点</button>
      <button class="item" data-act="chat">💬 AI 追问当前文章</button>
      <button class="item" data-act="pdf">PDF 双语阅读器</button>
      <button class="item" data-act="vocab">我的生词本</button>
      <button class="item" data-act="options">引擎与设置</button>
    `;

    this.menu.querySelector('[data-act="toggle"]')?.addEventListener('click', () => {
      this.callbacks.onToggleTranslate();
      this.refresh();
    });
    this.menu.querySelector('[data-act="mode"]')?.addEventListener('click', () => {
      this.callbacks.onSwitchMode(nextMode);
      this.refresh();
    });
    this.menu.querySelector('[data-act="screenshot"]')?.addEventListener('click', () => {
      this.callbacks.onScreenshot();
    });
    this.menu.querySelector('[data-act="summary"]')?.addEventListener('click', () => {
      this.callbacks.onSummarize();
    });
    this.menu.querySelector('[data-act="chat"]')?.addEventListener('click', () => {
      this.callbacks.onChat();
    });
    this.menu.querySelector('[data-act="pdf"]')?.addEventListener('click', () => {
      sendRuntimeMessage({
        type: 'OPEN_PDF_READER',
        url: state.isPdfPage ? location.href : undefined,
      }).catch(() => {});
    });
    this.menu.querySelector('[data-act="vocab"]')?.addEventListener('click', () => {
      sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'vocab' }).catch(() => {});
    });
    this.menu.querySelector('[data-act="options"]')?.addEventListener('click', () => {
      sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' }).catch(() => {});
    });
  }

  private maybeRenderPdfBanner(): void {
    const { isPdfPage } = this.callbacks.getState();
    if (!isPdfPage || this.pdfBanner) return;

    this.pdfBanner = document.createElement('div');
    this.pdfBanner.className = 'pdf-banner';
    this.pdfBanner.innerHTML = `
      <span>检测到 PDF 文档</span>
      <button class="pdf-btn" id="tans-open-pdf-now">在 Tans 双语阅读器中打开</button>
      <button class="pdf-dismiss" id="tans-dismiss-pdf" title="关闭">×</button>
    `;
    this.shadow.appendChild(this.pdfBanner);

    this.pdfBanner.querySelector('#tans-open-pdf-now')?.addEventListener('click', () => {
      sendRuntimeMessage({ type: 'OPEN_PDF_READER', url: location.href }).catch(() => {});
    });
    this.pdfBanner.querySelector('#tans-dismiss-pdf')?.addEventListener('click', () => {
      this.pdfBanner?.remove();
      this.pdfBanner = null;
    });
  }
}
