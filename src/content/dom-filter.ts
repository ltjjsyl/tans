import { TargetLanguage } from '../shared/types';

export const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'PRE',
  'CODE',
  'KBD',
  'SAMP',
  'VAR',
  'MATH',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'BUTTON',
  'HEAD',
  'META',
  'LINK',
  'TITLE',
  'IMG',
  'BR',
  'HR',
  'WBR',
]);

export const BLOCK_CANDIDATE_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'DT',
  'DD',
  'FIGCAPTION',
  'CAPTION',
  'TH',
  'TD',
  'SUMMARY',
  'DIV',
  'ARTICLE',
  'SECTION',
]);

const SKIP_CLASS_REGEX =
  /\b(katex|mathjax|mjx|notranslate|hljs|prism|code-block|highlight|cm-editor|monaco-editor|ace_editor|tans-)\b/i;

export function shouldSkipElement(el: Element, skipCodeAndMath = true): boolean {
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute('data-tans-ui') || el.hasAttribute('data-tans-block')) return true;
  if (el.getAttribute('translate') === 'no') return true;
  if (el.getAttribute('contenteditable') === 'true') return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;

  if (skipCodeAndMath) {
    const className = typeof el.className === 'string' ? el.className : '';
    if (className && SKIP_CLASS_REGEX.test(className)) {
      return true;
    }
    const tagLower = el.tagName.toLowerCase();
    if (tagLower.startsWith('mjx-') || tagLower === 'math') {
      return true;
    }
  }

  return false;
}

export function isAlreadyTargetLanguage(text: string, targetLang: TargetLanguage): boolean {
  const stripped = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!stripped) return true;

  if (targetLang === 'zh-CN' || targetLang === 'zh-TW') {
    const cjkMatches = stripped.match(/[\u4e00-\u9fff]/g);
    const ratio = (cjkMatches?.length ?? 0) / stripped.length;
    return ratio > 0.35;
  }

  if (targetLang === 'ja') {
    const jpMatches = stripped.match(/[\u3040-\u30ff]/g);
    return (jpMatches?.length ?? 0) / stripped.length > 0.25;
  }

  if (targetLang === 'ko') {
    const koMatches = stripped.match(/[\uac00-\ud7af]/g);
    return (koMatches?.length ?? 0) / stripped.length > 0.3;
  }

  return false;
}

export function isTranslatableText(
  text: string,
  targetLang: TargetLanguage,
  isHeading = false,
): boolean {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  if (clean.length < (isHeading ? 2 : 6)) return false;

  // Skip pure URLs, file paths, or code-like identifiers without spaces
  if (/^(https?:\/\/|www\.|\/[\w./-]+$)/i.test(clean)) return false;
  if (!isHeading && !clean.includes(' ') && clean.length < 18) return false;

  // Must contain at least some letters
  const letterCount = (clean.match(/[a-zA-Z\u00c0-\u024f]/g) ?? []).length;
  if (letterCount < (isHeading ? 2 : 4)) return false;

  // Skip if predominantly symbols/numbers (e.g. math expressions or code)
  const nonSpaceLen = clean.replace(/\s+/g, '').length;
  if (letterCount / nonSpaceLen < 0.35) return false;

  if (isAlreadyTargetLanguage(clean, targetLang)) return false;

  return true;
}

export function extractCleanText(el: Element): string {
  const parts: string[] = [];

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const child = node as Element;
    if (child.hasAttribute('data-tans-block') || child.hasAttribute('data-tans-ui')) return;
    if (SKIP_TAGS.has(child.tagName)) {
      if (child.tagName === 'CODE' || child.tagName === 'KBD') {
        const inlineCode = (child.textContent ?? '').trim();
        if (inlineCode && inlineCode.length <= 60 && !inlineCode.includes('\n')) {
          parts.push(` \`${inlineCode}\` `);
        }
      }
      return;
    }
    for (const grand of Array.from(child.childNodes)) {
      walk(grand);
    }
  }

  walk(el);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function hasNestedBlockCandidate(el: Element): boolean {
  for (const child of Array.from(el.children)) {
    if (child.hasAttribute('data-tans-block')) continue;
    if (
      child.tagName === 'P' ||
      child.tagName === 'H1' ||
      child.tagName === 'H2' ||
      child.tagName === 'H3' ||
      child.tagName === 'H4' ||
      child.tagName === 'H5' ||
      child.tagName === 'H6' ||
      child.tagName === 'LI' ||
      child.tagName === 'BLOCKQUOTE' ||
      child.tagName === 'ARTICLE' ||
      child.tagName === 'SECTION' ||
      child.tagName === 'PRE' ||
      child.tagName === 'TABLE' ||
      child.tagName === 'UL' ||
      child.tagName === 'OL'
    ) {
      return true;
    }
    if (child.tagName === 'DIV' && hasNestedBlockCandidate(child)) {
      return true;
    }
  }
  return false;
}

function hasDirectMeaningfulText(el: Element): boolean {
  let len = 0;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      len += (node.textContent ?? '').trim().length;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = (node as Element).tagName;
      if (tag === 'A' || tag === 'SPAN' || tag === 'STRONG' || tag === 'EM' || tag === 'B' || tag === 'I') {
        len += ((node as Element).textContent ?? '').trim().length;
      }
    }
  }
  return len >= 12;
}

export function collectTranslatableBlocks(
  root: ParentNode,
  targetLang: TargetLanguage,
  skipCodeAndMath = true,
): HTMLElement[] {
  const blocks: HTMLElement[] = [];
  const visited = new Set<Element>();

  function walk(node: Element) {
    if (visited.has(node)) return;
    if (shouldSkipElement(node, skipCodeAndMath)) return;

    // Skip navigation chrome & footers unless inside main/article
    if (
      (node.tagName === 'NAV' || node.tagName === 'HEADER' || node.tagName === 'FOOTER') &&
      !node.closest('article, main')
    ) {
      return;
    }

    const isBlockTag = BLOCK_CANDIDATE_TAGS.has(node.tagName);
    const isHeading = /^H[1-6]$/.test(node.tagName);

    if (isBlockTag && node instanceof HTMLElement) {
      // For generic containers (DIV/SECTION/ARTICLE), only translate leaf text containers
      const isGeneric =
        node.tagName === 'DIV' || node.tagName === 'SECTION' || node.tagName === 'ARTICLE';

      if (isGeneric) {
        if (!hasNestedBlockCandidate(node) && hasDirectMeaningfulText(node)) {
          const text = extractCleanText(node);
          if (isTranslatableText(text, targetLang, false)) {
            blocks.push(node);
            visited.add(node);
            return;
          }
        }
      } else if (node.tagName === 'LI' && hasNestedBlockCandidate(node)) {
        // Let nested P/UL inside LI handle themselves
      } else {
        const text = extractCleanText(node);
        if (isTranslatableText(text, targetLang, isHeading)) {
          blocks.push(node);
          visited.add(node);
          return;
        }
      }
    }

    for (const child of Array.from(node.children)) {
      walk(child);
    }
  }

  const startEl = root instanceof Document ? root.body : root instanceof Element ? root : null;
  if (startEl) {
    walk(startEl);
  }

  return blocks;
}
