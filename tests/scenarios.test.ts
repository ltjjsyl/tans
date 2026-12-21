import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageTranslator } from '../src/content/page-translator';
import { VocabHighlighter } from '../src/content/vocab-highlighter';
import {
  findActiveCue,
  parseYouTubeJson3,
  parseYouTubeXml,
} from '../src/content/video/subtitle-parser';
import { translateBatch, translationCache } from '../src/engines/index';
import { extractPdfParagraphs, RawPdfTextItem } from '../src/pages/pdf-reader/pdf-merger';
import { DEFAULT_SETTINGS, TranslationRequestItem, VocabItem } from '../src/shared/types';

// Mock IntersectionObserver to immediately mark observed elements as intersecting
class MockIntersectionObserver {
  private cb: IntersectionObserverCallback;
  constructor(cb: IntersectionObserverCallback) {
    this.cb = cb;
  }
  observe(target: Element) {
    this.cb(
      [{ target, isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  unobserve() {}
  disconnect() {}
}

describe('Scenario A: Tech Website Bilingual Reading & Vocab Highlighting', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    vi.stubGlobal('chrome', {
      runtime: {
        lastError: undefined,
        sendMessage: vi.fn((msg, cb) => {
          if (msg.type === 'TRANSLATE_BATCH') {
            const results = (msg.items as TranslationRequestItem[]).map((it) => ({
              id: it.id,
              translatedText: `[译] ${it.text}`,
              engine: 'google',
            }));
            cb({ ok: true, results });
          } else if (msg.type === 'GET_VOCAB') {
            const list: VocabItem[] = [
              {
                id: 'v1',
                word: 'quantization',
                translation: '量化',
                phonetic: '/ˌkwɒntɪˈzeɪʃən/',
                createdAt: Date.now(),
                reviewCount: 0,
                mastered: false,
              },
              {
                id: 'v2',
                word: 'transformer',
                translation: '变换器',
                createdAt: Date.now(),
                reviewCount: 3,
                mastered: true, // mastered words should NOT be highlighted
              },
            ];
            cb({ ok: true, list });
          }
        }),
      },
    });
  });

  it('translates English tech article, skips code/math/nav/Chinese, toggles replace mode, and cleanly restores DOM', async () => {
    document.body.innerHTML = `
      <nav><a href="/">Home</a><a href="/docs">Documentation</a></nav>
      <article>
        <h1>Efficient LLM Serving with Quantization</h1>
        <p>Post-training quantization reduces memory bandwidth for large transformer models.</p>
        <pre><code>python3 -m vllm.entrypoints.openai.api_server --quantization awq</code></pre>
        <div class="katex">\\text{Attention}(Q,K,V) = \\text{softmax}(QK^T/\\sqrt{d_k})V</div>
        <p>这段中文评论不需要被重复翻译。</p>
        <p>Run <code>docker compose up</code> to start the local inference server.</p>
      </article>
      <footer>Copyright 2026 Tech Docs</footer>
    `;

    const translator = new PageTranslator(structuredClone(DEFAULT_SETTINGS));
    translator.start();

    // Wait for 120ms batch flush debounce
    await new Promise((r) => setTimeout(r, 180));

    const injected = document.querySelectorAll('[data-tans-block="1"]');
    expect(injected).toHaveLength(3); // h1 + 2 English paragraphs
    expect(injected[0].textContent).toBe('[译] Efficient LLM Serving with Quantization');
    expect(injected[1].textContent).toContain('Post-training quantization');
    expect(injected[2].textContent).toContain('`docker compose up`');

    // Verify code block, KaTeX, nav, and Chinese paragraph were untouched
    expect(document.querySelector('pre')?.querySelector('[data-tans-block]')).toBeNull();
    expect(document.querySelector('.katex')?.querySelector('[data-tans-block]')).toBeNull();
    expect(document.querySelector('nav')?.querySelector('[data-tans-block]')).toBeNull();

    // Switch to replace-only mode
    translator.setDisplayMode('replace');
    expect(document.querySelectorAll('.tans-replace-hidden').length).toBeGreaterThan(0);

    // Switch back to bilingual mode
    translator.setDisplayMode('bilingual');
    expect(document.querySelectorAll('.tans-replace-hidden')).toHaveLength(0);

    // Stop translation and verify 100% clean DOM restoration
    translator.stop();
    expect(document.querySelectorAll('[data-tans-block="1"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-tans-observed="1"]')).toHaveLength(0);
  });

  it('highlights unmastered vocab words in prose while skipping code and mastered words', async () => {
    document.body.innerHTML = `
      <article>
        <p>Modern quantization makes transformer inference much faster.</p>
        <code>quantization_bits = 4</code>
      </article>
    `;

    const highlighter = new VocabHighlighter(structuredClone(DEFAULT_SETTINGS));
    await highlighter.run();

    const marks = document.querySelectorAll('[data-tans-vocab="1"]');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent?.toLowerCase()).toBe('quantization');
    expect((marks[0] as HTMLElement).title).toContain('量化');
    // Code block must not be highlighted
    expect(document.querySelector('code')?.querySelector('[data-tans-vocab]')).toBeNull();
  });
});

describe('Scenario B: Video Bilingual Subtitles (YouTube Auto-Caption & Playback Sync)', () => {
  it('merges fragmented auto-captions, prevents timestamp overlap, and syncs across seeks', () => {
    const json3 = {
      events: [
        { tStartMs: 0, dDurationMs: 1400, segs: [{ utf8: 'Welcome back' }] },
        { tStartMs: 1200, dDurationMs: 1800, segs: [{ utf8: 'to our systems' }] },
        { tStartMs: 2900, dDurationMs: 1600, segs: [{ utf8: 'architecture deep dive.' }] },
        { tStartMs: 6000, dDurationMs: 2500, segs: [{ utf8: 'First, let us inspect the KV cache.' }] },
        { tStartMs: 10000, dDurationMs: 2000, segs: [{ utf8: 'Notice the memory layout!' }] },
      ],
    };

    const cues = parseYouTubeJson3(json3);
    expect(cues).toHaveLength(3);
    expect(cues[0].text).toBe('Welcome back to our systems architecture deep dive.');
    expect(cues[1].text).toBe('First, let us inspect the KV cache.');
    expect(cues[2].text).toBe('Notice the memory layout!');

    // Playback timeline simulation (forward, gap, seek back)
    expect(findActiveCue(cues, 0.5)?.id).toBe(cues[0].id);
    expect(findActiveCue(cues, 5.2)).toBeNull(); // silence gap
    expect(findActiveCue(cues, 7.1)?.id).toBe(cues[1].id);
    expect(findActiveCue(cues, 11.0)?.id).toBe(cues[2].id);
    expect(findActiveCue(cues, 2.0)?.id).toBe(cues[0].id); // seek backward
  });

  it('handles XML fallback with HTML tags and entities cleanly', () => {
    const xml = `
      <transcript>
        <text start="1.0" dur="2.0"><i>GPU</i> &amp; CPU</text>
        <text start="3.2" dur="2.0">work together.</text>
      </transcript>
    `;
    const cues = parseYouTubeXml(xml);
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('GPU & CPU work together.');
  });
});

describe('Scenario C: PDF Bilingual Reader (ArXiv Two-Column Paper Reconstruction)', () => {
  function pdfItem(str: string, x: number, y: number, fontSize = 10, width?: number): RawPdfTextItem {
    return {
      str,
      transform: [fontSize, 0, 0, fontSize, x, y],
      width: width ?? str.length * fontSize * 0.5,
      height: fontSize,
    };
  }

  it('reconstructs title, two-column body, hyphenated words, and bullet items in reading order', () => {
    const items: RawPdfTextItem[] = [
      // Spanning title
      pdfItem('FlashAttention: Fast and Memory-Efficient Exact Attention', 60, 760, 15, 480),
      // Left column (x = 40..270)
      pdfItem('1. Introduction', 40, 710, 13, 120),
      pdfItem('Transformers are slow and memo-', 40, 690, 10, 210),
      pdfItem('ry-hungry on long sequences.', 40, 676, 10, 190),
      pdfItem('• IO-aware tiling algorithm.', 40, 650, 10, 180),
      pdfItem('• Exact attention without approx.', 40, 636, 10, 200),
      // Right column (x = 320..550)
      pdfItem('2. Method', 320, 710, 13, 90),
      pdfItem('We split Q, K, V into blocks', 320, 690, 10, 200),
      pdfItem('and load them into SRAM.', 320, 676, 10, 180),
      pdfItem('This avoids HBM reads.', 320, 650, 10, 160),
      pdfItem('Results show 3x speedup.', 320, 636, 10, 170),
      // Page number footer
      pdfItem('2', 295, 30, 9, 10),
    ];

    const paras = extractPdfParagraphs(items, 2, 600);

    // Title first
    expect(paras[0].isHeading).toBe(true);
    expect(paras[0].text).toContain('FlashAttention');

    // Left column before right column
    const texts = paras.map((p) => p.text);
    const introIdx = texts.findIndex((t) => t.includes('1. Introduction'));
    const methodIdx = texts.findIndex((t) => t.includes('2. Method'));
    expect(introIdx).toBeGreaterThan(0);
    expect(methodIdx).toBeGreaterThan(introIdx);

    // Hyphenated word rejoined cleanly
    expect(texts.some((t) => t.includes('memory-hungry'))).toBe(true);

    // Page number stripped
    expect(texts.some((t) => t === '2')).toBe(false);
  });
});

describe('Scenario D: Multi-Engine Orchestrator Fallback & Cache Hit', () => {
  beforeEach(async () => {
    await translationCache.clear();
  });

  it('falls back to secondary free engine when LLM has no API key and caches the result', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('edge.microsoft.com/translate/auth')) {
        return new Response('mock-edge-token', { status: 200 });
      }
      if (u.includes('cognitive.microsofttranslator.com')) {
        return new Response(
          JSON.stringify([{ translations: [{ text: '注意力机制就是你所需要的一切。' }] }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.engine = 'llm'; // LLM selected but API key is empty!
    settings.fallbackEngine = 'microsoft';

    // First call: LLM throws missing key -> falls back to Microsoft Edge
    const res1 = await translateBatch(
      [{ id: '1', text: 'Attention is all you need.', context: 'pdf' }],
      settings,
    );
    expect(res1[0].translatedText).toBe('注意力机制就是你所需要的一切。');
    expect(res1[0].engine).toBe('microsoft');
    expect(res1[0].cached).toBe(false);

    // Second call directly using Microsoft -> should hit cache without any fetch
    const callsBefore = fetchMock.mock.calls.length;
    const res2 = await translateBatch(
      [{ id: '2', text: 'Attention is all you need.', context: 'pdf' }],
      settings,
      'microsoft',
    );
    expect(res2[0].translatedText).toBe('注意力机制就是你所需要的一切。');
    expect(res2[0].cached).toBe(true);
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
  });
});
