export interface RawPdfTextItem {
  str: string;
  transform: number[]; // [scaleX, skewY, skewX, scaleY, x, y]
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

export interface PdfBbox {
  x: number;
  y: number; // bottom-most baseline in PDF coordinates (origin bottom-left)
  width: number;
  height: number; // extends upward from y
}

export interface CanvasRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PdfParagraph {
  id: string;
  text: string;
  isHeading: boolean;
  pageNumber: number;
  bbox: PdfBbox;
}

interface TextLine {
  x: number;
  xEnd: number;
  y: number;
  fontSize: number;
  text: string;
}

function joinTokens(prev: string, next: string): string {
  if (!prev) return next;
  if (!next) return prev;
  // Rejoin hyphenated line breaks like "transfor-" + "mers"
  if (/[a-zA-Z]-$/.test(prev) && /^[a-z]/.test(next)) {
    return `${prev.slice(0, -1)}${next}`;
  }
  if (/\s$/.test(prev) || /^\s/.test(next)) {
    return `${prev}${next}`;
  }
  return `${prev} ${next}`;
}

function buildLines(items: RawPdfTextItem[]): TextLine[] {
  const cleanItems = items
    .filter((it) => it.str && it.str.trim().length > 0 && Array.isArray(it.transform))
    .map((it) => {
      const x = it.transform[4] ?? 0;
      const y = it.transform[5] ?? 0;
      const fontSize = Math.abs(it.transform[0] || it.transform[3] || it.height || 10);
      const width = it.width ?? it.str.length * fontSize * 0.5;
      return { str: it.str, x, xEnd: x + width, y, fontSize };
    });

  if (cleanItems.length === 0) return [];

  // Group items that share roughly the same Y baseline AND are horizontally adjacent
  // (preventing left-column and right-column lines at the same Y from being fused)
  cleanItems.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextLine[] = [];
  for (const it of cleanItems) {
    const maxHorizGap = Math.max(28, it.fontSize * 3.0);
    const existing = lines.find(
      (l) =>
        Math.abs(l.y - it.y) <= Math.max(2.5, l.fontSize * 0.35) &&
        it.x >= l.x - maxHorizGap &&
        it.x <= l.xEnd + maxHorizGap,
    );
    if (existing) {
      if (it.x < existing.x) {
        existing.text = `${it.str} ${existing.text}`;
        existing.x = it.x;
      } else {
        const gap = it.x - existing.xEnd;
        existing.text =
          gap > it.fontSize * 0.18
            ? `${existing.text} ${it.str}`
            : `${existing.text}${it.str}`;
      }
      existing.xEnd = Math.max(existing.xEnd, it.xEnd);
      existing.fontSize = Math.max(existing.fontSize, it.fontSize);
    } else {
      lines.push({
        x: it.x,
        xEnd: it.xEnd,
        y: it.y,
        fontSize: it.fontSize,
        text: it.str,
      });
    }
  }

  for (const l of lines) {
    l.text = l.text.replace(/\s+/g, ' ').trim();
  }

  return lines.filter((l) => l.text.length > 0);
}

function splitTwoColumnsIfNeeded(lines: TextLine[], pageWidth: number): TextLine[] {
  if (lines.length < 10 || pageWidth <= 0) {
    return [...lines].sort((a, b) => b.y - a.y || a.x - b.x);
  }

  const midX = pageWidth / 2;
  const leftLines: TextLine[] = [];
  const rightLines: TextLine[] = [];
  let spanningCount = 0;

  for (const l of lines) {
    if (l.xEnd < midX + pageWidth * 0.03) {
      leftLines.push(l);
    } else if (l.x > midX - pageWidth * 0.03) {
      rightLines.push(l);
    } else {
      spanningCount++;
    }
  }

  const isTwoColumn =
    leftLines.length >= 4 &&
    rightLines.length >= 4 &&
    spanningCount < lines.length * 0.35;

  if (!isTwoColumn) {
    return [...lines].sort((a, b) => b.y - a.y || a.x - b.x);
  }

  const spanningTop = lines
    .filter((l) => !leftLines.includes(l) && !rightLines.includes(l))
    .sort((a, b) => b.y - a.y);

  leftLines.sort((a, b) => b.y - a.y);
  rightLines.sort((a, b) => b.y - a.y);

  return [...spanningTop, ...leftLines, ...rightLines];
}

function computeLinesBbox(lines: TextLine[]): PdfBbox {
  if (lines.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxTop = -Infinity;

  for (const l of lines) {
    if (l.x < minX) minX = l.x;
    if (l.xEnd > maxX) maxX = l.xEnd;
    const bottom = l.y - l.fontSize * 0.2;
    const top = l.y + l.fontSize * 1.05;
    if (bottom < minY) minY = bottom;
    if (top > maxTop) maxTop = top;
  }

  return {
    x: Math.max(0, minX),
    y: Math.max(0, minY),
    width: Math.max(10, maxX - minX),
    height: Math.max(10, maxTop - minY),
  };
}

export function extractPdfParagraphs(
  items: RawPdfTextItem[],
  pageNumber: number,
  pageWidth = 600,
): PdfParagraph[] {
  const rawLines = buildLines(items);
  if (rawLines.length === 0) return [];

  const ordered = splitTwoColumnsIfNeeded(rawLines, pageWidth);

  const sizes = ordered.map((l) => l.fontSize).sort((a, b) => a - b);
  const medianFont = sizes[Math.floor(sizes.length / 2)] || 10;

  const paragraphs: PdfParagraph[] = [];
  let currentText = '';
  let currentIsHeading = false;
  let currentLines: TextLine[] = [];
  let prevLine: TextLine | null = null;

  const flush = () => {
    const clean = currentText.replace(/\s+/g, ' ').trim();
    if (clean && !/^\d{1,4}$/.test(clean)) {
      paragraphs.push({
        id: `p${pageNumber}-${paragraphs.length}`,
        text: clean,
        isHeading: currentIsHeading,
        pageNumber,
        bbox: computeLinesBbox(currentLines),
      });
    }
    currentText = '';
    currentIsHeading = false;
    currentLines = [];
  };

  for (const line of ordered) {
    const isHeading = line.fontSize >= medianFont * 1.22 && line.text.length <= 160;

    if (!prevLine) {
      currentText = line.text;
      currentIsHeading = isHeading;
      currentLines = [line];
      prevLine = line;
      continue;
    }

    const yDelta = prevLine.y - line.y;
    const columnJumped = yDelta < -medianFont * 2;
    const largeVerticalGap = yDelta > Math.max(prevLine.fontSize, line.fontSize) * 1.65;
    const headingBoundary = isHeading !== currentIsHeading;
    const bulletStart = /^([•●▪\-–—]|\d+[.)]|\[\d+\])\s+/.test(line.text);
    const prevEndedSentence = /[.!?。！？:]$/.test(prevLine.text);
    const indentedNewPara =
      prevEndedSentence && line.x - prevLine.x > medianFont * 1.2 && yDelta > 0;

    if (columnJumped || largeVerticalGap || headingBoundary || bulletStart || indentedNewPara) {
      flush();
      currentText = line.text;
      currentIsHeading = isHeading;
      currentLines = [line];
    } else {
      currentText = joinTokens(currentText, line.text);
      currentLines.push(line);
    }

    prevLine = line;
  }

  flush();
  return paragraphs;
}

export function pdfBboxToCanvasRect(
  bbox: PdfBbox,
  pageHeight: number,
  scale: number,
): CanvasRect {
  const pad = 3 * scale;
  const left = Math.max(0, bbox.x * scale - pad);
  const top = Math.max(0, (pageHeight - (bbox.y + bbox.height)) * scale - pad);
  const width = bbox.width * scale + pad * 2;
  const height = bbox.height * scale + pad * 2;
  return { left, top, width, height };
}

export function findParagraphAtCanvasPoint(
  paragraphs: PdfParagraph[],
  clickX: number,
  clickY: number,
  pageHeight: number,
  scale: number,
): PdfParagraph | null {
  for (const p of paragraphs) {
    const r = pdfBboxToCanvasRect(p.bbox, pageHeight, scale);
    if (
      clickX >= r.left &&
      clickX <= r.left + r.width &&
      clickY >= r.top &&
      clickY <= r.top + r.height
    ) {
      return p;
    }
  }
  return null;
}
