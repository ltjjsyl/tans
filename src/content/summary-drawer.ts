import { AiAssistResult } from '../engines/ai-assistant';
import { renderMarkdownLite } from '../shared/markdown-lite';
import { sendRuntimeMessage } from '../shared/messaging';
import { ChatMessage } from '../shared/types';
import { collectTranslatableBlocks, extractCleanText } from './dom-filter';

const QUICK_PROMPTS = [
  '用通俗的比喻解释核心原理',
  '列出文中关键技术概念与术语',
  '这篇文章有哪些局限或注意事项？',
];

export class SummaryDrawer {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private panel: HTMLDivElement;
  private activeTab: 'summary' | 'chat' = 'summary';

  private lastSummary = '';
  private lastUrl = '';
  private summaryLoading = false;
  private summaryResult: AiAssistResult | null = null;

  private chatMessages: ChatMessage[] = [];
  private chatLoading = false;
  private chatError: AiAssistResult | null = null;

  constructor() {
    this.host = document.createElement('div');
    this.host.setAttribute('data-tans-ui', 'summary-drawer');
    this.host.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483646;pointer-events:none;';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }
      .drawer {
        position: fixed;
        top: 16px;
        right: 16px;
        width: 420px;
        max-width: calc(100vw - 32px);
        height: min(680px, calc(100vh - 32px));
        display: none;
        flex-direction: column;
        background: #ffffff;
        color: #0f172a;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        box-shadow: 0 20px 50px rgba(15, 23, 42, 0.24);
        pointer-events: auto;
        overflow: hidden;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 14px;
        background: linear-gradient(135deg, #eff6ff, #f5f3ff);
        border-bottom: 1px solid #e2e8f0;
      }
      .title { font-size: 14px; font-weight: 700; color: #1e293b; }
      .sub { font-size: 11px; color: #64748b; margin-top: 2px; max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .close { border: none; background: transparent; cursor: pointer; font-size: 18px; color: #64748b; padding: 2px 6px; }
      .close:hover { color: #0f172a; }
      .tabs {
        display: flex;
        gap: 6px;
        padding: 8px 14px;
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
      }
      .tab {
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
      .tab.active { background: #2563eb; border-color: #2563eb; color: #ffffff; }
      .body { padding: 14px 16px; overflow-y: auto; flex: 1; font-size: 13.5px; line-height: 1.7; color: #1e293b; }
      .tans-md-h { margin: 10px 0 5px; font-size: 13.5px; font-weight: 700; color: #2563eb; }
      .tans-md-h:first-child { margin-top: 0; }
      .tans-md-p { margin: 5px 0; }
      .tans-md-ul { margin: 5px 0; padding-left: 18px; }
      .tans-md-ul li { margin: 3px 0; }
      .tans-md-code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-family: ui-monospace, monospace; font-size: 12px; color: #0f172a; }
      .chat-list { display: flex; flex-direction: column; gap: 10px; }
      .msg-user {
        align-self: flex-end;
        max-width: 85%;
        background: #2563eb;
        color: #ffffff;
        padding: 8px 12px;
        border-radius: 12px 12px 2px 12px;
        font-size: 13px;
        line-height: 1.55;
        word-break: break-word;
      }
      .msg-ai {
        align-self: flex-start;
        max-width: 94%;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        color: #0f172a;
        padding: 10px 12px;
        border-radius: 12px 12px 12px 2px;
        font-size: 13px;
        line-height: 1.65;
        word-break: break-word;
      }
      .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
      .chip {
        border: 1px solid #ddd6fe;
        background: #f5f3ff;
        color: #5b21b6;
        border-radius: 999px;
        padding: 5px 10px;
        font-size: 12px;
        cursor: pointer;
      }
      .chip:hover { background: #ede9fe; }
      .chat-form {
        display: flex;
        gap: 6px;
        padding: 10px 12px;
        background: #f8fafc;
        border-top: 1px solid #e2e8f0;
      }
      .chat-input {
        flex: 1;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 7px 10px;
        font-size: 13px;
        outline: none;
      }
      .chat-input:focus { border-color: #2563eb; }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 14px;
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
      .btn:disabled { opacity: 0.55; cursor: not-allowed; }
      .btn-primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
      .btn-primary:hover:not(:disabled) { background: #1d4ed8; }
      .warn { background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; border-radius: 10px; padding: 12px; font-size: 13px; line-height: 1.6; }
    `;
    this.shadow.appendChild(style);

    this.panel = document.createElement('div');
    this.panel.className = 'drawer';
    this.shadow.appendChild(this.panel);

    document.documentElement.appendChild(this.host);
  }

  async open(tab: 'summary' | 'chat' = 'summary', forceRegenerate = false): Promise<void> {
    if (this.lastUrl !== location.href) {
      this.lastSummary = '';
      this.summaryResult = null;
      this.chatMessages = [];
      this.chatError = null;
      this.lastUrl = location.href;
    }

    this.activeTab = tab;
    this.panel.style.display = 'flex';

    if (tab === 'summary') {
      if (!forceRegenerate && this.lastSummary) {
        this.summaryResult = { ok: true, content: this.lastSummary };
        this.render();
        return;
      }
      await this.generateSummary();
    } else {
      this.render();
    }
  }

  close(): void {
    this.panel.style.display = 'none';
  }

  private async generateSummary(): Promise<void> {
    this.summaryLoading = true;
    this.render();

    const articleText = this.extractPageArticleText();
    const res = await sendRuntimeMessage<AiAssistResult>({
      type: 'SUMMARIZE_CONTENT',
      title: document.title,
      content: articleText,
      sourceType: 'webpage',
    }).catch((err) => ({ ok: false, error: String(err) }) as AiAssistResult);

    this.summaryLoading = false;
    this.summaryResult = res;
    if (res.ok && res.content) {
      this.lastSummary = res.content;
    }
    this.render();
  }

  private async sendChat(question: string): Promise<void> {
    const q = question.trim();
    if (!q || this.chatLoading) return;

    this.chatError = null;
    this.chatMessages = [...this.chatMessages, { role: 'user', content: q }];
    this.chatLoading = true;
    this.render();
    this.scrollBodyToBottom();

    const articleText = this.extractPageArticleText();
    const res = await sendRuntimeMessage<AiAssistResult>({
      type: 'CHAT_WITH_CONTENT',
      title: document.title,
      content: articleText,
      sourceType: 'webpage',
      messages: this.chatMessages,
    }).catch((err) => ({ ok: false, error: String(err) }) as AiAssistResult);

    this.chatLoading = false;
    if (res.ok && res.content) {
      this.chatMessages = [...this.chatMessages, { role: 'assistant', content: res.content }];
    } else {
      this.chatError = res;
    }
    this.render();
    this.scrollBodyToBottom();
  }

  private scrollBodyToBottom(): void {
    const body = this.panel.querySelector('.body');
    if (body) body.scrollTop = body.scrollHeight;
  }

  private extractPageArticleText(): string {
    const mainRoot = document.querySelector('article, main, [role="main"]') || document.body;
    const blocks = collectTranslatableBlocks(mainRoot, 'en', true);
    if (blocks.length > 0) {
      return blocks.map((b) => extractCleanText(b)).join('\n\n');
    }
    return (mainRoot.textContent || '').replace(/\s+/g, ' ').trim();
  }

  private render(): void {
    const title = this.escapeHtml(document.title || location.hostname);

    let bodyHtml = '';
    let bottomHtml = '';

    if (this.activeTab === 'summary') {
      if (this.summaryLoading) {
        bodyHtml = `
          <div style="padding:36px 0;text-align:center;color:#64748b;">
            <div style="font-size:15px;font-weight:600;color:#2563eb;margin-bottom:6px;">✨ 正在提炼全文要点…</div>
            <div style="font-size:12px;">已自动跳过导航栏与代码块，专注提取核心正文</div>
          </div>
        `;
      } else if (this.summaryResult?.ok && this.summaryResult.content) {
        bodyHtml = renderMarkdownLite(this.summaryResult.content);
      } else if (this.summaryResult) {
        bodyHtml = this.renderErrorBox(this.summaryResult);
      } else {
        bodyHtml = `<div style="text-align:center;padding:30px 0;color:#64748b;">点击下方“重新生成”提取本页要点</div>`;
      }

      bottomHtml = `
        <div class="footer">
          <button class="btn" id="tans-sum-regen" ${this.summaryLoading ? 'disabled' : ''}>重新生成</button>
          <button class="btn btn-primary" id="tans-sum-copy" ${
            this.summaryLoading || !this.summaryResult?.content ? 'disabled' : ''
          }>复制 Markdown</button>
        </div>
      `;
    } else {
      const msgsHtml = this.chatMessages
        .map((m) =>
          m.role === 'user'
            ? `<div class="msg-user">${this.escapeHtml(m.content)}</div>`
            : `<div class="msg-ai">${renderMarkdownLite(m.content)}</div>`,
        )
        .join('');

      const emptyGuide =
        this.chatMessages.length === 0
          ? `
            <div style="color:#64748b;font-size:13px;margin-bottom:8px;">
              基于当前网页正文向 AI 追问任何技术细节或难懂概念：
            </div>
            <div class="chips">
              ${QUICK_PROMPTS.map(
                (p, i) => `<button class="chip" data-chip="${i}">${this.escapeHtml(p)}</button>`,
              ).join('')}
            </div>
          `
          : '';

      const loadingHtml = this.chatLoading
        ? `<div class="msg-ai" style="color:#2563eb;font-weight:500;">✨ 思考中…</div>`
        : '';

      const errHtml = this.chatError ? this.renderErrorBox(this.chatError) : '';

      bodyHtml = `${emptyGuide}<div class="chat-list">${msgsHtml}${loadingHtml}${errHtml}</div>`;

      bottomHtml = `
        <form class="chat-form" id="tans-chat-form">
          <input class="chat-input" id="tans-chat-input" placeholder="针对本文提问（如：这段代码为什么这么写？）" ${
            this.chatLoading ? 'disabled' : ''
          } />
          <button class="btn btn-primary" type="submit" ${this.chatLoading ? 'disabled' : ''}>发送</button>
          ${
            this.chatMessages.length > 0
              ? `<button class="btn" type="button" id="tans-chat-clear" title="清空对话">清空</button>`
              : ''
          }
        </form>
      `;
    }

    this.panel.innerHTML = `
      <div class="header">
        <div>
          <div class="title">✨ Tans AI 阅读助手</div>
          <div class="sub">${title}</div>
        </div>
        <button class="close" id="tans-sum-close" title="关闭">×</button>
      </div>
      <div class="tabs">
        <button class="tab ${this.activeTab === 'summary' ? 'active' : ''}" id="tans-tab-summary">全文要点总结</button>
        <button class="tab ${this.activeTab === 'chat' ? 'active' : ''}" id="tans-tab-chat">上下文追问 (${this.chatMessages.length})</button>
      </div>
      <div class="body">${bodyHtml}</div>
      ${bottomHtml}
    `;

    this.panel.querySelector('#tans-sum-close')?.addEventListener('click', () => this.close());
    this.panel.querySelector('#tans-tab-summary')?.addEventListener('click', () => {
      this.open('summary', false);
    });
    this.panel.querySelector('#tans-tab-chat')?.addEventListener('click', () => {
      this.open('chat', false);
    });
    this.panel.querySelector('#tans-sum-regen')?.addEventListener('click', () => {
      this.generateSummary();
    });
    this.panel.querySelector('#tans-sum-opt')?.addEventListener('click', () => {
      sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' }).catch(() => {});
    });
    this.panel.querySelector('#tans-sum-copy')?.addEventListener('click', async (e) => {
      if (!this.summaryResult?.content) return;
      await navigator.clipboard.writeText(this.summaryResult.content).catch(() => {});
      (e.currentTarget as HTMLButtonElement).textContent = '已复制 ✓';
    });

    this.panel.querySelectorAll('[data-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.chip);
        if (QUICK_PROMPTS[idx]) this.sendChat(QUICK_PROMPTS[idx]);
      });
    });

    this.panel.querySelector('#tans-chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = this.panel.querySelector('#tans-chat-input') as HTMLInputElement | null;
      if (input?.value.trim()) {
        const val = input.value;
        input.value = '';
        this.sendChat(val);
      }
    });

    this.panel.querySelector('#tans-chat-clear')?.addEventListener('click', () => {
      this.chatMessages = [];
      this.chatError = null;
      this.render();
    });
  }

  private renderErrorBox(res: AiAssistResult): string {
    const err = this.escapeHtml(res.error || 'AI 请求失败');
    return `
      <div class="warn">
        <div style="margin-bottom:${res.needsConfig ? '10px' : '0'}">${err}</div>
        ${
          res.needsConfig
            ? `<button class="btn btn-primary" id="tans-sum-opt">前往配置大模型 (DeepSeek / Ollama)</button>`
            : ''
        }
      </div>
    `;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
