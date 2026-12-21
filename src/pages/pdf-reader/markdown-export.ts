import { VocabItem } from '../../shared/types';
import { PdfParagraph } from './pdf-merger';

export interface BilingualExportParagraph extends PdfParagraph {
  translated?: string;
}

export interface BilingualMarkdownOptions {
  title: string;
  pageNumber: number;
  numPages: number;
  summary?: string;
  paragraphs: BilingualExportParagraph[];
  vocabItems?: VocabItem[];
}

export function buildBilingualPdfMarkdown(opts: BilingualMarkdownOptions): string {
  const lines: string[] = [];
  const docTitle = opts.title || 'Untitled PDF';

  lines.push(`# ${docTitle} (第 ${opts.pageNumber} / ${opts.numPages} 页)`);
  lines.push('');
  lines.push(`> 由 **Tans 双语阅读助手** 导出 · ${new Date().toISOString().slice(0, 10)}`);
  lines.push('');

  if (opts.summary?.trim()) {
    lines.push('## AI 本页要点总结');
    lines.push('');
    lines.push(opts.summary.trim());
    lines.push('');
  }

  lines.push('## 双语对照正文');
  lines.push('');

  for (const p of opts.paragraphs) {
    if (p.isHeading) {
      lines.push(`### ${p.text}`);
      if (p.translated) {
        lines.push(`**${p.translated}**`);
      }
      lines.push('');
    } else {
      lines.push(`> ${p.text}`);
      lines.push('');
      if (p.translated) {
        lines.push(p.translated);
        lines.push('');
      }
    }
  }

  if (opts.vocabItems && opts.vocabItems.length > 0) {
    lines.push('## 相关生词');
    lines.push('');
    for (const v of opts.vocabItems) {
      lines.push(`- **${v.word}**${v.phonetic ? ` (${v.phonetic})` : ''}：${v.translation}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
