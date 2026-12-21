import { getSettings, onSettingsChanged } from '../shared/storage';
import { PageState, RuntimeMessage, TansSettings } from '../shared/types';
import { FloatingOrb } from './floating-orb';
import { PageTranslator } from './page-translator';
import { ScreenshotOverlay } from './screenshot-overlay';
import { SelectionTranslator } from './selection';
import { SummaryDrawer } from './summary-drawer';
import { SubtitleOverlay } from './video/subtitle-overlay';
import { VocabHighlighter } from './vocab-highlighter';

function isPdfUrl(url: string): boolean {
  return (
    /\.pdf(\?|#|$)/i.test(url) ||
    /arxiv\.org\/pdf\//i.test(url) ||
    document.contentType === 'application/pdf'
  );
}

function matchSiteRule(settings: TansSettings, hostname: string): 'auto' | 'never' | null {
  for (const rule of settings.siteRules) {
    const pattern = rule.pattern.trim().toLowerCase();
    if (!pattern) continue;
    if (hostname.toLowerCase().includes(pattern)) {
      return rule.action;
    }
  }
  return null;
}

async function bootstrap() {
  if (window.top !== window.self) {
    // Avoid duplicating floating UI inside small iframes
    return;
  }

  let settings = await getSettings();
  const pdfPage = isPdfUrl(location.href);

  let orb: FloatingOrb;
  const pageTranslator = new PageTranslator(settings, () => orb?.refresh());
  const selectionTranslator = new SelectionTranslator(settings);
  const summaryDrawer = new SummaryDrawer();
  const screenshotOverlay = new ScreenshotOverlay();
  const subtitleOverlay = new SubtitleOverlay(settings);
  const vocabHighlighter = new VocabHighlighter(settings);

  orb = new FloatingOrb(settings, {
    onToggleTranslate: () => pageTranslator.toggle(),
    onSwitchMode: (mode) => {
      pageTranslator.setDisplayMode(mode);
      if (!pageTranslator.isActive()) {
        pageTranslator.start();
      }
    },
    onSummarize: () => {
      summaryDrawer.open('summary');
    },
    onChat: () => {
      summaryDrawer.open('chat');
    },
    onScreenshot: () => {
      screenshotOverlay.start();
    },
    getState: () => ({
      active: pageTranslator.isActive(),
      displayMode: pageTranslator.getStats().displayMode,
      isPdfPage: pdfPage,
    }),
  });

  // Apply site rules
  const siteRule = matchSiteRule(settings, location.hostname);
  if (siteRule === 'auto' && !pdfPage) {
    pageTranslator.start();
  }

  // Highlight saved vocabulary words unobtrusively
  if (!pdfPage) {
    setTimeout(() => vocabHighlighter.run(), 1200);
  }

  // Live-react to settings changes
  onSettingsChanged((next) => {
    settings = next;
    pageTranslator.updateSettings(next);
    selectionTranslator.updateSettings(next);
    subtitleOverlay.updateSettings(next);
    orb.updateSettings(next);
  });

  // Listen to commands from Popup & Background Service Worker
  chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _sender, sendResponse) => {
    switch (msg.type) {
      case 'TOGGLE_PAGE_TRANSLATE': {
        const active = pageTranslator.toggle(msg.displayMode);
        orb.refresh();
        sendResponse({ ok: true, active });
        return false;
      }
      case 'SET_DISPLAY_MODE': {
        pageTranslator.setDisplayMode(msg.displayMode);
        if (!pageTranslator.isActive()) {
          pageTranslator.start();
        }
        orb.refresh();
        sendResponse({ ok: true });
        return false;
      }
      case 'TOGGLE_SUBTITLES': {
        const active = subtitleOverlay.toggle(msg.enabled);
        sendResponse({ ok: true, active });
        return false;
      }
      case 'SHOW_SELECTION_TRANSLATION': {
        selectionTranslator.showManual(msg.text);
        sendResponse({ ok: true });
        return false;
      }
      case 'EXPLAIN_SELECTION_TEXT': {
        selectionTranslator.showExplain(msg.text);
        sendResponse({ ok: true });
        return false;
      }
      case 'OPEN_SUMMARY_DRAWER': {
        summaryDrawer.open(msg.tab || 'summary');
        sendResponse({ ok: true });
        return false;
      }
      case 'START_SCREENSHOT_MODE': {
        screenshotOverlay.start();
        sendResponse({ ok: true });
        return false;
      }
      case 'GET_PAGE_STATE': {
        const stats = pageTranslator.getStats();
        const state: PageState = {
          active: pageTranslator.isActive(),
          displayMode: stats.displayMode,
          translatedCount: stats.translatedCount,
          totalBlocks: stats.totalBlocks,
          isPdfPage: pdfPage,
          hasVideo: subtitleOverlay.hasVideo(),
          subtitleActive: subtitleOverlay.isActive(),
        };
        sendResponse({ ok: true, state });
        return false;
      }
      default:
        return false;
    }
  });
}

bootstrap().catch((err) => {
  console.warn('[Tans] Content bootstrap error:', err);
});
