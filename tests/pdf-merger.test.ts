import { describe, expect, it } from 'vitest';
import { buildBilingualPdfMarkdown } from '../src/pages/pdf-reader/markdown-export';
import {
  extractPdfParagraphs,
  findParagraphAtCanvasPoint,
  pdfBboxToCanvasRect,
  RawPdfTextItem,
} from '../src/pages/pdf-reader/pdf-merger';

function item(str: string, x: number, y: number, fontSize = 10, width?: number): RawPdfTextItem {
  return {
    str,
    transform: [fontSize, 0, 0, fontSize, x, y],
    width: width ?? str.length * fontSize * 0.5,
    height: fontSize,
  };
}

describe('pdf-merger', () => {
  it('merges hyphenated line breaks and separates headings from body paragraphs', () => {
    const items: RawPdfTextItem[] = [
      item('1. Introduction', 50, 740, 14),
      item('Large language models rely on transfor-', 50, 710, 10),
      item('mers to process long sequences efficiently.', 50, 696, 10),
      item('In this paper, we propose a faster cache.', 50, 668, 10),
      item('1', 300, 40, 9), // page number should be skipped
    ];

    const paras = extractPdfParagraphs(items, 1, 600);
    expect(paras).toHaveLength(3);
    expect(paras[0].isHeading).toBe(true);
    expect(paras[0].text).toBe('1. Introduction');
    expect(paras[1].text).toBe(
      'Large language models rely on transformers to process long sequences efficiently.',
    );
    expect(paras[2].text).toBe('In this paper, we propose a faster cache.');

    // Verify bbox & bidirectional click hit-testing
    const pageHeight = 800;
    const scale = 1.5;
    const rect = pdfBboxToCanvasRect(paras[1].bbox, pageHeight, scale);
    expect(rect.width).toBeGreaterThan(50);
    expect(rect.height).toBeGreaterThan(20);
    const hit = findParagraphAtCanvasPoint(
      paras,
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
      pageHeight,
      scale,
    );
    expect(hit?.id).toBe(paras[1].id);
  });

  it('orders two-column academic paper layouts left column then right column', () => {
    const items: RawPdfTextItem[] = [
      // Left column (x=40..250)
      item('Left line one', 40, 700, 10, 180),
      item('Left line two', 40, 686, 10, 180),
      item('Left line three', 40, 672, 10, 180),
      item('Left line four.', 40, 658, 10, 180),
      // Right column (x=320..540)
      item('Right line one', 320, 700, 10, 180),
      item('Right line two', 320, 686, 10, 180),
      item('Right line three', 320, 672, 10, 180),
      item('Right line four.', 320, 658, 10, 180),
      // Extra lines so total >= 10
      item('Left line five.', 40, 644, 10, 180),
      item('Right line five.', 320, 644, 10, 180),
    ];

    const paras = extractPdfParagraphs(items, 1, 600);
    expect(paras.length).toBeGreaterThanOrEqual(2);
    expect(paras[0].text).toContain('Left line one');
    expect(paras[0].text).not.toContain('Right line one');
    expect(paras[paras.length - 1].text).toContain('Right line one');
  });

  it('exports bilingual Markdown notes with summary, paragraphs, and vocab', () => {
    const md = buildBilingualPdfMarkdown({
      title: 'Attention Is All You Need',
      pageNumber: 1,
      numPages: 15,
      summary: '提出了完全基于注意力机制的 Transformer 架构。',
      paragraphs: [
        {
          id: 'p1-0',
          text: 'Abstract',
          translated: '摘要',
          isHeading: true,
          pageNumber: 1,
          bbox: { x: 50, y: 700, width: 100, height: 15 },
        },
        {
          id: 'p1-1',
          text: 'We propose a new simple network architecture, the Transformer.',
          translated: '我们提出了一种全新的简洁网络架构——Transformer。',
          isHeading: false,
          pageNumber: 1,
          bbox: { x: 50, y: 660, width: 300, height: 24 },
        },
      ],
      vocabItems: [
        {
          id: 'v1',
          word: 'architecture',
          translation: '架构',
          phonetic: '/ˈɑːrkɪtektʃər/',
          createdAt: Date.now(),
          reviewCount: 0,
          mastered: false,
        },
      ],
    });

    expect(md).toContain('# Attention Is All You Need (第 1 / 15 页)');
    expect(md).toContain('## AI 本页要点总结');
    expect(md).toContain('### Abstract');
    expect(md).toContain('> We propose a new simple network architecture');
    expect(md).toContain('- **architecture** (/ˈɑːrkɪtektʃər/)：架构');
  });
});
