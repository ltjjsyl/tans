import { describe, expect, it, vi } from 'vitest';
import {
  analyzeImageRegion,
  chatWithContext,
  explainSentence,
  summarizeContent,
  truncateForSummary,
} from '../src/engines/ai-assistant';
import { renderMarkdownLite } from '../src/shared/markdown-lite';
import { DEFAULT_SETTINGS, LlmConfig } from '../src/shared/types';

describe('ai-assistant (sentence breakdown, summary, vision & chat)', () => {
  it('returns needsConfig=true when cloud LLM API key is missing', async () => {
    const llm: LlmConfig = { ...DEFAULT_SETTINGS.llm, preset: 'deepseek', apiKey: '' };
    const res = await explainSentence(
      'Notwithstanding the overhead of synchronization, lock-free queues improve tail latency.',
      undefined,
      llm,
    );
    expect(res.ok).toBe(false);
    expect(res.needsConfig).toBe(true);
  });

  it('allows local Ollama without API key and returns structured breakdown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content:
                    '### 核心大意\n尽管存在同步开销，无锁队列仍能改善尾延迟。\n\n### 句子骨架\n- 主干：`lock-free queues improve tail latency`',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const ollama: LlmConfig = {
      ...DEFAULT_SETTINGS.llm,
      preset: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen2.5:7b',
      apiKey: '',
    };

    const res = await explainSentence(
      'Notwithstanding the overhead of synchronization, lock-free queues improve tail latency.',
      'In high-throughput servers...',
      ollama,
    );
    expect(res.ok).toBe(true);
    expect(res.model).toBe('qwen2.5:7b');
    expect(res.content).toContain('核心大意');
  });

  it('summarizes long webpage/PDF content with smart head+tail truncation', async () => {
    const longText = 'A'.repeat(15000);
    const truncated = truncateForSummary(longText, 1000);
    expect(truncated.length).toBeLessThan(1100);
    expect(truncated).toContain('中间部分已截断');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '### 一句话结论 (TL;DR)\n本文介绍了高效注意力机制。',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const llm: LlmConfig = { ...DEFAULT_SETTINGS.llm, apiKey: 'sk-test' };
    const res = await summarizeContent(
      'FlashAttention Paper',
      'Transformers suffer from quadratic memory complexity in sequence length. We propose IO-aware tiling.',
      'pdf',
      llm,
    );
    expect(res.ok).toBe(true);
    expect(res.content).toContain('一句话结论');
  });

  it('sends OpenAI-compatible multimodal payload for screenshot OCR & diagram analysis', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '### 图片核心含义\n这是一张 Transformer 架构图。' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const llm: LlmConfig = { ...DEFAULT_SETTINGS.llm, preset: 'openai', apiKey: 'sk-vision', model: 'gpt-4o-mini' };
    const res = await analyzeImageRegion('data:image/png;base64,iVBORw0KGgo=', 'explain', llm);
    expect(res.ok).toBe(true);
    expect(res.content).toContain('Transformer 架构图');

    const body = JSON.parse((fetchSpy.mock.calls[0] as unknown[])[1] ? ((fetchSpy.mock.calls[0] as unknown as [string, { body: string }])[1].body) : '{}');
    expect(body.messages[0].content[1].type).toBe('image_url');
    expect(body.messages[0].content[1].image_url.url).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('supports multi-turn contextual chat grounded in webpage/PDF content', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Zero-copy 通过避免内核态到用户态的重复拷贝来降低 CPU 开销。' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const llm: LlmConfig = { ...DEFAULT_SETTINGS.llm, apiKey: 'sk-chat' };
    const res = await chatWithContext(
      'Linux Zero-Copy Explained',
      'sendfile() transfers data directly between file descriptors inside the kernel.',
      'webpage',
      [{ role: 'user', content: 'zero-copy 省了哪次拷贝？' }],
      llm,
    );
    expect(res.ok).toBe(true);
    expect(res.content).toContain('Zero-copy');
  });

  it('renders Markdown headings, bold, code, lists safely without XSS', () => {
    const md = `### 核心要点\n- 支持 **KV Cache** 和 \`FlashAttention\`\n- <script>alert(1)</script>`;
    const html = renderMarkdownLite(md);
    expect(html).toContain('<h4 class="tans-md-h">核心要点</h4>');
    expect(html).toContain('<strong>KV Cache</strong>');
    expect(html).toContain('<code class="tans-md-code">FlashAttention</code>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
