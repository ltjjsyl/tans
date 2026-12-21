import {
  analyzeImageRegion,
  chatWithContext,
  explainSentence,
  summarizeContent,
} from '../engines/ai-assistant';
import { lookupEnglishWord } from '../engines/dictionary';
import { testEngineConnection, translateBatch, translationCache } from '../engines/index';
import {
  deleteVocabItem,
  getSettings,
  getVocabList,
  saveSettings,
  saveVocabItem,
  updateVocabItem,
} from '../shared/storage';
import { RuntimeMessage } from '../shared/types';

function openExtensionPage(page: 'options' | 'vocab' | 'pdf-reader', query?: string) {
  const path = `src/pages/${page}/index.html${query ? `?${query}` : ''}`;
  const url = chrome.runtime.getURL(path);
  chrome.tabs.create({ url });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'tans-translate-page',
      title: 'Tans: 开启/关闭当前网页双语翻译',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'tans-summarize-page',
      title: 'Tans: AI 一键总结 / 追问本页',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'tans-screenshot-translate',
      title: 'Tans: 框选截图 AI 翻译与图表精讲 (Alt+S)',
      contexts: ['page', 'image', 'video'],
    });
    chrome.contextMenus.create({
      id: 'tans-translate-selection',
      title: 'Tans: 翻译选中文本 "%s"',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'tans-explain-selection',
      title: 'Tans: AI 拆解长难句 "%s"',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'tans-open-pdf',
      title: 'Tans: 在 PDF 双语阅读器中打开',
      contexts: ['page', 'link'],
    });
    chrome.contextMenus.create({
      id: 'tans-open-vocab',
      title: 'Tans: 打开生词本',
      contexts: ['page'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'tans-translate-page' && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_PAGE_TRANSLATE' }).catch(() => {});
  } else if (info.menuItemId === 'tans-summarize-page' && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'OPEN_SUMMARY_DRAWER' }).catch(() => {});
  } else if (info.menuItemId === 'tans-screenshot-translate' && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'START_SCREENSHOT_MODE' }).catch(() => {});
  } else if (info.menuItemId === 'tans-translate-selection' && tab?.id && info.selectionText) {
    chrome.tabs
      .sendMessage(tab.id, {
        type: 'SHOW_SELECTION_TRANSLATION',
        text: info.selectionText,
      })
      .catch(() => {});
  } else if (info.menuItemId === 'tans-explain-selection' && tab?.id && info.selectionText) {
    chrome.tabs
      .sendMessage(tab.id, {
        type: 'EXPLAIN_SELECTION_TEXT',
        text: info.selectionText,
      })
      .catch(() => {});
  } else if (info.menuItemId === 'tans-open-pdf') {
    const targetUrl = info.linkUrl || tab?.url || '';
    const isPdfLike = /\.pdf(\?|$|#)/i.test(targetUrl) || targetUrl.includes('arxiv.org/pdf');
    openExtensionPage('pdf-reader', isPdfLike ? `url=${encodeURIComponent(targetUrl)}` : undefined);
  } else if (info.menuItemId === 'tans-open-vocab') {
    openExtensionPage('vocab');
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-page-translate') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId) {
        chrome.tabs.sendMessage(tabId, { type: 'TOGGLE_PAGE_TRANSLATE' }).catch(() => {});
      }
    });
  } else if (command === 'start-screenshot-translate') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId) {
        chrome.tabs.sendMessage(tabId, { type: 'START_SCREENSHOT_MODE' }).catch(() => {});
      }
    });
  } else if (command === 'open-pdf-reader') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentUrl = tabs[0]?.url || '';
      const isPdfLike = /\.pdf(\?|$|#)/i.test(currentUrl) || currentUrl.includes('arxiv.org/pdf');
      openExtensionPage(
        'pdf-reader',
        isPdfLike ? `url=${encodeURIComponent(currentUrl)}` : undefined,
      );
    });
  }
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case 'TRANSLATE_BATCH': {
        const settings = await getSettings();
        const results = await translateBatch(
          message.items,
          settings,
          message.engine,
          message.targetLang,
        );
        return { ok: true, results };
      }
      case 'LOOKUP_WORD': {
        const entry = await lookupEnglishWord(message.word);
        return { ok: true, entry };
      }
      case 'EXPLAIN_SENTENCE': {
        const settings = await getSettings();
        return explainSentence(message.text, message.context, settings.llm, settings.targetLang);
      }
      case 'SUMMARIZE_CONTENT': {
        const settings = await getSettings();
        return summarizeContent(
          message.title,
          message.content,
          message.sourceType,
          settings.llm,
          settings.targetLang,
        );
      }
      case 'CHAT_WITH_CONTENT': {
        const settings = await getSettings();
        return chatWithContext(
          message.title,
          message.content,
          message.sourceType,
          message.messages,
          settings.llm,
          settings.targetLang,
        );
      }
      case 'CAPTURE_VISIBLE_TAB': {
        const windowId = sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
        const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
        return { ok: true, dataUrl };
      }
      case 'ANALYZE_IMAGE': {
        const settings = await getSettings();
        return analyzeImageRegion(
          message.imageDataUrl,
          message.mode,
          settings.llm,
          settings.targetLang,
        );
      }
      case 'TEST_ENGINE': {
        const settings = await getSettings();
        const llm = message.llm ?? settings.llm;
        const result = await testEngineConnection(message.engine, llm, settings.targetLang);
        return result;
      }
      case 'GET_SETTINGS': {
        const settings = await getSettings();
        return { ok: true, settings };
      }
      case 'SAVE_SETTINGS': {
        const settings = await saveSettings(message.settings);
        return { ok: true, settings };
      }
      case 'GET_VOCAB': {
        const list = await getVocabList();
        return { ok: true, list };
      }
      case 'SAVE_VOCAB_ITEM': {
        const item = await saveVocabItem(message.item);
        return { ok: true, item };
      }
      case 'UPDATE_VOCAB_ITEM': {
        const list = await updateVocabItem(message.id, message.patch);
        return { ok: true, list };
      }
      case 'DELETE_VOCAB_ITEM': {
        const list = await deleteVocabItem(message.id);
        return { ok: true, list };
      }
      case 'CLEAR_CACHE': {
        await translationCache.clear();
        return { ok: true };
      }
      case 'OPEN_PDF_READER': {
        openExtensionPage(
          'pdf-reader',
          message.url ? `url=${encodeURIComponent(message.url)}` : undefined,
        );
        return { ok: true };
      }
      case 'OPEN_PAGE': {
        openExtensionPage(message.page, message.query);
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Unhandled message type' };
    }
  })()
    .then((res) => sendResponse(res))
    .catch((err) => {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    });

  return true; // keep channel open for async response
});
