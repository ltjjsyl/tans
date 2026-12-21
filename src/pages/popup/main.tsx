import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookMarked,
  Camera,
  FileText,
  Languages,
  MessageSquare,
  Settings,
  Sparkles,
  Subtitles,
} from 'lucide-react';
import { sendRuntimeMessage, sendTabMessage } from '../../shared/messaging';
import { getSettings, saveSettings } from '../../shared/storage';
import { DisplayMode, EngineId, PageState, TansSettings } from '../../shared/types';
import '../styles/theme.css';

const ENGINE_LABELS: Record<EngineId, string> = {
  google: 'Google 翻译（免费免配置）',
  microsoft: '微软 Edge 翻译（免费免配置）',
  mymemory: 'MyMemory（免费备用）',
  llm: 'AI 大模型（DeepSeek / OpenAI / Ollama）',
};

function PopupApp() {
  const [settings, setSettings] = useState<TansSettings | null>(null);
  const [tabId, setTabId] = useState<number | null>(null);
  const [tabUrl, setTabUrl] = useState<string>('');
  const [pageState, setPageState] = useState<PageState | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  useEffect(() => {
    getSettings().then(setSettings);

    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return;
      setTabId(tab.id);
      setTabUrl(tab.url || '');
      try {
        const res = await sendTabMessage<{ ok: boolean; state?: PageState }>(tab.id, {
          type: 'GET_PAGE_STATE',
        });
        if (res?.ok && res.state) {
          setPageState(res.state);
        }
      } catch {
        // Content script not available (e.g. chrome:// page or local PDF viewer)
      }
    });
  }, []);

  const handleTogglePage = async () => {
    if (!tabId) return;
    try {
      const res = await sendTabMessage<{ ok: boolean; active?: boolean }>(tabId, {
        type: 'TOGGLE_PAGE_TRANSLATE',
        displayMode: settings?.displayMode,
      });
      if (res?.ok) {
        setPageState((prev) =>
          prev
            ? { ...prev, active: !!res.active }
            : {
                active: !!res.active,
                displayMode: settings?.displayMode || 'bilingual',
                translatedCount: 0,
                totalBlocks: 0,
                isPdfPage: false,
                hasVideo: false,
                subtitleActive: false,
              },
        );
      }
    } catch {
      setStatusMsg('当前页面不支持直接注入（如浏览器内置页），可点击下方打开 PDF 阅读器。');
    }
  };

  const handleDisplayMode = async (mode: DisplayMode) => {
    const next = await saveSettings({ displayMode: mode });
    setSettings(next);
    if (tabId) {
      sendTabMessage(tabId, { type: 'SET_DISPLAY_MODE', displayMode: mode }).catch(() => {});
    }
    setPageState((prev) => (prev ? { ...prev, displayMode: mode } : prev));
  };

  const handleEngineChange = async (engine: EngineId) => {
    const next = await saveSettings({ engine });
    setSettings(next);
    if (engine === 'llm' && !next.llm.apiKey && next.llm.preset !== 'ollama') {
      setStatusMsg('提示：使用云端大模型请先在“设置”中填写 API Key。');
    } else {
      setStatusMsg('');
    }
  };

  const handleToggleSubtitles = async () => {
    if (!tabId) return;
    const res = await sendTabMessage<{ ok: boolean; active?: boolean }>(tabId, {
      type: 'TOGGLE_SUBTITLES',
    }).catch(() => null);
    if (res?.ok) {
      setPageState((prev) => (prev ? { ...prev, subtitleActive: !!res.active } : prev));
    }
  };

  const isPdfUrl =
    /\.pdf(\?|#|$)/i.test(tabUrl) || /arxiv\.org\/pdf\//i.test(tabUrl) || pageState?.isPdfPage;

  if (!settings) return null;

  return (
    <div style={{ width: 340, padding: 14, background: 'var(--bg)' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            译
          </span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Tans 双语阅读助手</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>网页 · 视频字幕 · PDF</div>
          </div>
        </div>
        <button
          className="btn"
          style={{ padding: '5px 8px' }}
          title="引擎与高级设置"
          onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'options' })}
        >
          <Settings size={15} />
        </button>
      </div>

      {/* Main Action */}
      <div className="card" style={{ padding: 12, marginBottom: 10 }}>
        <button
          className={`btn ${pageState?.active ? '' : 'btn-primary'}`}
          style={{ width: '100%', padding: '10px 14px', fontSize: 14, fontWeight: 600 }}
          onClick={handleTogglePage}
        >
          <Languages size={17} />
          {pageState?.active ? '关闭当前网页翻译 (Alt+T)' : '开启当前网页双语翻译 (Alt+T)'}
        </button>

        {pageState?.active && (
          <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center' }}>
            已翻译 {pageState.translatedCount} 个段落（滚动页面将自动懒加载翻译）
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 10 }}>
          <button
            className={`btn ${settings.displayMode === 'bilingual' ? 'btn-primary' : ''}`}
            style={{ fontSize: 12.5 }}
            onClick={() => handleDisplayMode('bilingual')}
          >
            双语对照
          </button>
          <button
            className={`btn ${settings.displayMode === 'replace' ? 'btn-primary' : ''}`}
            style={{ fontSize: 12.5 }}
            onClick={() => handleDisplayMode('replace')}
          >
            仅看译文
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
          <button
            className="btn"
            style={{
              fontSize: 12,
              background: '#f5f3ff',
              borderColor: '#ddd6fe',
              color: '#5b21b6',
            }}
            onClick={async () => {
              if (!tabId) return;
              try {
                await sendTabMessage(tabId, { type: 'OPEN_SUMMARY_DRAWER', tab: 'summary' });
                window.close();
              } catch {
                setStatusMsg('当前页面不支持提取正文总结。');
              }
            }}
          >
            <Sparkles size={14} /> AI 总结本页
          </button>
          <button
            className="btn"
            style={{
              fontSize: 12,
              background: '#f0f9ff',
              borderColor: '#bae6fd',
              color: '#0369a1',
            }}
            onClick={async () => {
              if (!tabId) return;
              try {
                await sendTabMessage(tabId, { type: 'OPEN_SUMMARY_DRAWER', tab: 'chat' });
                window.close();
              } catch {
                setStatusMsg('当前页面不支持上下文追问。');
              }
            }}
          >
            <MessageSquare size={14} /> AI 追问本文
          </button>
        </div>

        <button
          className="btn"
          style={{
            width: '100%',
            marginTop: 6,
            fontSize: 12.5,
            background: '#fefce8',
            borderColor: '#fde047',
            color: '#854d0e',
          }}
          onClick={async () => {
            if (!tabId) return;
            try {
              await sendTabMessage(tabId, { type: 'START_SCREENSHOT_MODE' });
              window.close();
            } catch {
              setStatusMsg('当前页面不支持框选截屏（如浏览器内置页）。');
            }
          }}
        >
          <Camera size={15} /> 框选截图 AI 翻译 / 图表精讲 (Alt+S)
        </button>
      </div>

      {/* Engine Switcher */}
      <div className="card" style={{ padding: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
          当前翻译引擎
        </div>
        <select
          className="select"
          value={settings.engine}
          onChange={(e) => handleEngineChange(e.target.value as EngineId)}
        >
          {(Object.keys(ENGINE_LABELS) as EngineId[]).map((id) => (
            <option key={id} value={id}>
              {ENGINE_LABELS[id]}
            </option>
          ))}
        </select>
        {statusMsg && (
          <div style={{ marginTop: 6, fontSize: 11.5, color: '#b45309', lineHeight: 1.4 }}>
            {statusMsg}
          </div>
        )}
      </div>

      {/* Video Subtitle Quick Toggle (shown when video exists) */}
      {pageState?.hasVideo && (
        <div
          className="card"
          style={{
            padding: 10,
            marginBottom: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 500 }}>
            <Subtitles size={16} color="#2563eb" /> 视频双语字幕
          </div>
          <button
            className={`btn ${pageState.subtitleActive ? 'btn-primary' : ''}`}
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={handleToggleSubtitles}
          >
            {pageState.subtitleActive ? '已开启' : '已关闭'}
          </button>
        </div>
      )}

      {/* Quick Tools */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button
          className="card"
          style={{
            padding: '10px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--text)',
          }}
          onClick={() =>
            sendRuntimeMessage({
              type: 'OPEN_PDF_READER',
              url: isPdfUrl ? tabUrl : undefined,
            })
          }
        >
          <FileText size={16} color="#2563eb" />
          <span>{isPdfUrl ? '双语打开此 PDF' : 'PDF 双语阅读器'}</span>
        </button>

        <button
          className="card"
          style={{
            padding: '10px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--text)',
          }}
          onClick={() => sendRuntimeMessage({ type: 'OPEN_PAGE', page: 'vocab' })}
        >
          <BookMarked size={16} color="#10b981" />
          <span>我的生词本</span>
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<PopupApp />);
