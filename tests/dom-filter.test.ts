import { describe, expect, it } from 'vitest';
import {
  collectTranslatableBlocks,
  extractCleanText,
  isAlreadyTargetLanguage,
  isTranslatableText,
} from '../src/content/dom-filter';

describe('dom-filter', () => {
  it('skips code blocks, KaTeX math, and already-Chinese paragraphs', () => {
    document.body.innerHTML = `
      <main>
        <h1>Understanding Transformer Attention Mechanisms</h1>
        <p>Self-attention lets each token attend to every other token in the sequence.</p>
        <pre><code>const x = attention(Q, K, V);</code></pre>
        <div class="katex">E = mc^2</div>
        <p>这是一段已经是中文的技术说明，不需要再次翻译。</p>
        <p>Use <code>npm run build</code> to bundle the Chrome extension cleanly.</p>
      </main>
    `;

    const blocks = collectTranslatableBlocks(document, 'zh-CN', true);
    const texts = blocks.map((el) => extractCleanText(el));

    expect(texts).toHaveLength(3);
    expect(texts[0]).toBe('Understanding Transformer Attention Mechanisms');
    expect(texts[1]).toContain('Self-attention lets each token');
    expect(texts[2]).toContain('`npm run build`');
  });

  it('detects already target language and skips pure URLs/symbols', () => {
    expect(isAlreadyTargetLanguage('这是一段中文技术文档 with API', 'zh-CN')).toBe(true);
    expect(isAlreadyTargetLanguage('This is an English technical paragraph.', 'zh-CN')).toBe(false);
    expect(isTranslatableText('https://github.com/ltjjsyl/tans', 'zh-CN')).toBe(false);
    expect(isTranslatableText('12345 + 67890 = 80235', 'zh-CN')).toBe(false);
    expect(isTranslatableText('Fast KV-cache compression for long context', 'zh-CN')).toBe(true);
  });
});
