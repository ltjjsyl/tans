import { AiAssistResult } from '../engines/ai-assistant';
import { renderMarkdownLite } from '../shared/markdown-lite';
import { sendRuntimeMessage } from '../shared/messaging';
import { ImageAnalyzeMode } from '../shared/types';

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class ScreenshotOverlay {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private backdrop: HTMLDivElement;
  private selectionBox: HTMLDivElement;
  private hint: HTMLDivElement;
  private resultPanel: HTMLDivElement;

  private dragging = false;
  private startX = 0;
  private startY = 0;
  private currentCroppedUrl = '';
  private currentMode: ImageAnalyzeMode = 'explain';

  constructor() {
    this.host = document.createElement('div');
    this.host.setAttribute('data-tans-ui', 'screenshot');
    this.host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }
      .backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.35);
        cursor: crosshair;
        display: none;
        pointer-events: auto;
        user-select: none;
      }
      .hint {
        position: fixed;
        top: 18px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.88);
        color: #f8fafc;
        padding: 8px 16px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 500;
        box-shadow: 0 8px 24px rgba(0,0,0,0.3);
        pointer-events: none;
      }
      .sel-box {
        position: fixed;
        border: 2px solid #3b82f6;
        background: rgba(59, 130, 246, 0.14);
        box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.35);
        display: none;
        pointer-events: none;
      }
      .panel {
        position: fixed;
        top: 24px;
        right: 24px;
        width: 440px;
        max-width: calc(100vw - 32px);
        max-height: calc(100vh - 48px);
        display: none;
        flex-direction: column;
        background: #ffffff;
        color: #0f172a;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        box-shadow: 0 22px 54px rgba(15, 23, 42, 0.28);
        pointer-events: auto;
        overflow: hidden;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 11px 14px;
        background: linear-gradient(135deg, #eff6ff, #f5f3ff);
        border-bottom: 1px solid #e2e8f0;
      }
      .title { font-size: 14px; font-weight: 700; color: #1e293b; }
      .close { border: none; background: transparent; cursor: pointer; font-size: 18px; color: #64748b; padding: 2px 6px; }
      .close:hover { color: #0f172a; }
      .mode-bar {
        display: flex;
        gap: 6px;
        padding: 8px 14px;
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
      }
      .tab-btn {
        flex: 1;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        border-radius: 8px;
        padding: 6px 10px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .tab-btn.active {
        background: #2563eb;
        border-color: #2563eb;
        color: #ffffff;
      }
      .body { padding: 14px; overflow-y: auto; flex: 1; font-size: 13.5px; line-height: 1.68; }
      .thumb {
        width: 100%;
        max-height: 170px;
        object-fit: contain;
        border-radius: 8px;
        border: 1px solid #e2e8f0;
        background: #0f172a;
        margin-bottom: 12px;
      }
      .tans-md-h { margin: 10px 0 5px; font-size: 13.5px; font-weight: 700; color: #2563eb; }
      .tans-md-h:first-child { margin-top: 0; }
      .tans-md-p { margin: 5px 0; }
      .tans-md-ul { margin: 5px 0; padding-left: 18px; }
      .tans-md-ul li { margin: 3px 0; }
      .tans-md-code { background: #f1f5f9; padding: 1px 4px; border-radius: 4px; font-family: ui-monospace, monospace; font-size: 12px; }
      .warn { background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; border-radius: 10px; padding: 12px; font-size: 12.5px; line-height: 1.6; white-space: pre-wrap; }
      .footer {
        display: flex;
        justify-content: space-between;
        padding: 9px 14px;
        background: #f8fafc;
        border-top: 1px solid #e2e8f0;
        gap: 8px;
      }
      .btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e293b;
        border-radius: 8px;
        padding: 6px 11px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
      .btn:hover:not(:disabled) { background: #f1f5f9; }
      .btn-primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
      .btn-primary:hover:not(:disabled) { background: #1d4ed8; }
    `;
    this.shadow.appendChild(style);

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'backdrop';

    this.hint = document.createElement('div');
    this.hint.className = 'hint';
    this.hint.textContent = '拖拽框选视频 PPT / 论文架构图 / 公式区域（按 ESC 取消）';
    this.backdrop.appendChild(this.hint);

    this.selectionBox = document.createElement('div');
    this.selectionBox.className = 'sel-box';
    this.backdrop.appendChild(this.selectionBox);

    this.resultPanel = document.createElement('div');
    this.resultPanel.className = 'panel';

    this.shadow.appendChild(this.backdrop);
    this.shadow.appendChild(this.resultPanel);
    document.documentElement.appendChild(this.host);

    this.bindEvents();
  }

  start(): void {
    this.resultPanel.style.display = 'none';
    this.selectionBox.style.display = 'none';
    this.backdrop.style.display = 'block';
    this.dragging = false;
  }

  cancel(): void {
    this.dragging = false;
    this.backdrop.style.display = 'none';
    this.selectionBox.style.display = 'none';
  }

  private bindEvents(): void {
    this.backdrop.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.selectionBox.style.left = `${this.startX}px`;
      this.selectionBox.style.top = `${this.startY}px`;
      this.selectionBox.style.width = '0px';
      this.selectionBox.style.height = '0px';
      this.selectionBox.style.display = 'block';
    });

    this.backdrop.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      const x = Math.min(this.startX, e.clientX);
      const y = Math.min(this.startY, e.clientY);
      const w = Math.abs(e.clientX - this.startX);
      const h = Math.abs(e.clientY - this.startY);
      this.selectionBox.style.left = `${x}px`;
      this.selectionBox.style.top = `${y}px`;
      this.selectionBox.style.width = `${w}px`;
      this.selectionBox.style.height = `${h}px`;
    });

    this.backdrop.addEventListener('mouseup', async (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      const rect: CropRect = {
        x: Math.min(this.startX, e.clientX),
        y: Math.min(this.startY, e.clientY),
        width: Math.abs(e.clientX - this.startX),
        height: Math.abs(e.clientY - this.startY),
      };
      this.cancel();

      if (rect.width < 16 || rect.height < 16) return;

      // Wait two animation frames so the selection overlay is completely gone before captureVisibleTab
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await this.captureAndAnalyze(rect);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.backdrop.style.display === 'block') {
        this.cancel();
      }
    });
  }

  private async cropImage(fullDataUrl: string, rect: CropRect): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scaleX = img.naturalWidth / window.innerWidth;
        const scaleY = img.naturalHeight / window.innerHeight;
        const sx = Math.max(0, Math.round(rect.x * scaleX));
        const sy = Math.max(0, Math.round(rect.y * scaleY));
        const sw = Math.min(img.naturalWidth - sx, Math.round(rect.width * scaleX));
        const sh = Math.min(img.naturalHeight - sy, Math.round(rect.height * scaleY));

        const canvas = document.createElement('canvas');
        // Cap max dimension at 1400px to keep multimodal payload fast & crisp
        const maxDim = 1400;
        const ratio = Math.min(1, maxDim / Math.max(sw, sh));
        canvas.width = Math.max(1, Math.round(sw * ratio));
        canvas.height = Math.max(1, Math.round(sh * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('无法解码截屏图像'));
      img.src = fullDataUrl;
    });
  }

  private async captureAndAnalyze(rect: CropRect): Promise<void> {
    this.resultPanel.style.display = 'flex';
    this.renderPanel({ loading: true, statusText: '正在截取选中区域…' });

    try {
      const cap = await sendRuntimeMessage<{ ok: boolean; dataUrl?: string; error?: string }>({
        type: 'CAPTURE_VISIBLE_TAB',
      });
      if (!cap?.ok || !cap.dataUrl) {
        this.renderPanel({
          loading: false,
          result: { ok: false, error: cap?.error || '截屏失败，请重试。' },
        });
        return;
      }

      this.currentCroppedUrl = await this.cropImage(cap.dataUrl, rect);
      await this.runAnalysis(this.currentMode);
    } catch (err) {
      this.renderPanel({
        loading: false,
        result: { ok: false, error: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  private async runAnalysis(mode: ImageAnalyzeMode): Promise<void> {
    this.currentMode = mode;
    this.renderPanel({
      loading: true,
      statusText: mode === 'explain' ? '正在调用视觉大模型精讲图表/PPT…' : '正在识别文字并翻译…',
    });

    const res = await sendRuntimeMessage<AiAssistResult>({
      type: 'ANALYZE_IMAGE',
      imageDataUrl: this.currentCroppedUrl,
      mode,
    }).catch((err) => ({ ok: false, error: String(err) }) as AiAssistResult);

    this.renderPanel({ loading: false, result: res });
  }

  private renderPanel(state: {
    loading: boolean;
    statusText?: string;
    result?: AiAssistResult;
  }): void {
    let bodyHtml = this.currentCroppedUrl
      ? `<img class="thumb" src="${this.currentCroppedUrl}" alt="截图预览" />`
      : '';

    if (state.loading) {
      bodyHtml += `<div style="text-align:center;padding:18px 0;color:#2563eb;font-weight:600;">✨ ${
        state.statusText || '分析中…'
      }</div>`;
    } else if (state.result?.ok && state.result.content) {
      bodyHtml += renderMarkdownLite(state.result.content);
    } else if (state.result) {
      const escaped = (state.result.error || '分析失败')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      bodyHtml += `
        <div class="warn">${escaped}${
          state.result.needsConfig
            ? `<div style="margin-top:10px;"><button class="btn btn-primary" id="tans-ss-opt">前往配置视觉大模型 (GPT-4o / Gemini / Ollama)</button></div>`
            : ''
        }</div>
      `;
    }

    this.resultPanel.innerHTML = `
      <div class="header">
        <div class="title">📷 截图 AI 翻译与图表精讲</div>
        <button class="close" id="tans-ss-close" title="关闭">×</button>
      </div>
      <div class="mode-bar">
        <button class="tab-btn ${this.currentMode === 'explain' ? 'active' : ''}" id="tans-mode-explain">图表 / PPT / 公式精讲</button>
        <button class="tab-btn ${this.currentMode === 'translate' ? 'active' : ''}" id="tans-mode-trans">纯文字 OCR 翻译</button>
      </div>
      <div class="body">${bodyHtml}</div>
      <div class="footer">
        <button class="btn" id="tans-ss-recap">重新框选</button>
        <button class="btn btn-primary" id="tans-ss-copy" ${
          state.loading || !state.result?.content ? 'disabled' : ''
        }>复制 Markdown</button>
      </div>
    `;

    this.resultPanel.querySelector('#tans-ss-close')?.addEventListener('click', () => {
      this.resultPanel.style.display = 'none';
    });
    this.resultPanel.querySelector('#tans-ss-recap')?.addEventListener('click', () => {
      this.start();
    });
    this.resultPanel.querySelector('#tans-mode-explain')?.addEventListener('click', () => {
      if (this.currentCroppedUrl) this.runAnalysis('explain');
    });
    this.resultPanel.querySelector('#tans-mode-trans')?.addEventListener('click', () => {
      if (this.currentCroppedUrl) this.runAnalysis('translate');
    });
    this.resultPanel.querySelector('#tans-ss-opt')?.addEventListener('click', () => {
      sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' }).catch(() => {});
    });
    this.resultPanel.querySelector('#tans-ss-copy')?.addEventListener('click', async (e) => {
      if (!state.result?.content) return;
      await navigator.clipboard.writeText(state.result.content).catch(() => {});
      (e.currentTarget as HTMLButtonElement).textContent = '已复制 ✓';
    });
  }
}
