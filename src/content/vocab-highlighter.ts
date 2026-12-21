import { sendRuntimeMessage } from '../shared/messaging';
import { TansSettings, VocabItem } from '../shared/types';
import { SKIP_TAGS } from './dom-filter';

const HIGHLIGHT_STYLE_ID = 'tans-vocab-highlight-style';

export class VocabHighlighter {
  private enabled: boolean;
  private applied = false;

  constructor(settings: TansSettings) {
    this.enabled = settings.highlightSavedVocab;
  }

  async run(): Promise<void> {
    if (!this.enabled || this.applied) return;
    this.applied = true;

    const res = await sendRuntimeMessage<{ ok: boolean; list?: VocabItem[] }>({
      type: 'GET_VOCAB',
    }).catch(() => ({ ok: false, list: [] }));

    const list = (res?.list ?? []).filter(
      (item) => !item.mastered && /^[a-zA-Z][a-zA-Z-]{2,28}$/.test(item.word.trim()),
    );
    if (list.length === 0) return;

    this.injectStyle();

    const lookup = new Map<string, VocabItem>();
    for (const item of list.slice(0, 300)) {
      lookup.set(item.word.trim().toLowerCase(), item);
    }

    const escapedWords = Array.from(lookup.keys()).map((w) =>
      w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    );
    const regex = new RegExp(`\\b(${escapedWords.join('|')})\\b`, 'gi');

    const root = document.querySelector('article, main') || document.body;
    if (!root) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (
          parent.closest(
            '[data-tans-ui], [data-tans-block], [data-tans-vocab], pre, code, a, button, input, textarea',
          )
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        const text = node.textContent ?? '';
        if (text.trim().length < 3) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current && textNodes.length < 400) {
      textNodes.push(current as Text);
      current = walker.nextNode();
    }

    for (const textNode of textNodes) {
      const value = textNode.nodeValue ?? '';
      regex.lastIndex = 0;
      if (!regex.test(value)) continue;

      regex.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = regex.exec(value)) !== null) {
        if (match.index > lastIndex) {
          frag.appendChild(document.createTextNode(value.slice(lastIndex, match.index)));
        }
        const matchedText = match[0];
        const vocab = lookup.get(matchedText.toLowerCase());
        const mark = document.createElement('span');
        mark.className = 'tans-vocab-mark';
        mark.setAttribute('data-tans-vocab', '1');
        mark.title = vocab
          ? `${vocab.word}${vocab.phonetic ? ` ${vocab.phonetic}` : ''}: ${vocab.translation}`
          : '';
        mark.textContent = matchedText;
        frag.appendChild(mark);
        lastIndex = regex.lastIndex;
      }

      if (lastIndex < value.length) {
        frag.appendChild(document.createTextNode(value.slice(lastIndex)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }
  }

  private injectStyle(): void {
    if (document.getElementById(HIGHLIGHT_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = HIGHLIGHT_STYLE_ID;
    style.textContent = `
      .tans-vocab-mark {
        border-bottom: 1.5px dotted #f59e0b;
        background: rgba(245, 158, 11, 0.08);
        border-radius: 2px;
        cursor: help;
      }
    `;
    document.head.appendChild(style);
  }
}
