import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CheckCircle2,
  Cpu,
  Globe,
  Plus,
  Save,
  Sliders,
  Subtitles,
  Trash2,
  Zap,
} from 'lucide-react';
import { sendRuntimeMessage } from '../../shared/messaging';
import { getSettings, saveSettings } from '../../shared/storage';
import {
  BilingualStyle,
  EngineId,
  LLM_PRESETS,
  LlmConfig,
  SiteRule,
  TansSettings,
  TargetLanguage,
} from '../../shared/types';
import '../styles/theme.css';

function OptionsApp() {
  const [settings, setSettings] = useState<TansSettings | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    sample?: string;
    latencyMs?: number;
    error?: string;
  } | null>(null);
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleAction, setNewRuleAction] = useState<SiteRule['action']>('auto');
  const [cacheCleared, setCacheCleared] = useState(false);

  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  if (!settings) return null;

  const update = (patch: Partial<TansSettings>) => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateLlm = (patch: Partial<LlmConfig>) => {
    setSettings((prev) => (prev ? { ...prev, llm: { ...prev.llm, ...patch } } : prev));
  };

  const handleSelectPreset = (preset: LlmConfig['preset']) => {
    const meta = LLM_PRESETS[preset];
    updateLlm({
      preset,
      baseUrl: meta.baseUrl,
      model: meta.defaultModel,
    });
  };

  const handleSave = async () => {
    await saveSettings(settings);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    await saveSettings(settings);
    const res = await sendRuntimeMessage<{
      ok: boolean;
      sample?: string;
      latencyMs?: number;
      error?: string;
    }>({
      type: 'TEST_ENGINE',
      engine: settings.engine,
      llm: settings.llm,
    }).catch((err) => ({ ok: false, error: String(err) }));
    setTestResult(res);
    setTesting(false);
  };

  const handleAddRule = () => {
    const pattern = newRulePattern.trim();
    if (!pattern) return;
    update({
      siteRules: [...settings.siteRules, { pattern, action: newRuleAction }],
    });
    setNewRulePattern('');
  };

  const handleRemoveRule = (idx: number) => {
    update({
      siteRules: settings.siteRules.filter((_, i) => i !== idx),
    });
  };

  const handleClearCache = async () => {
    await sendRuntimeMessage({ type: 'CLEAR_CACHE' });
    setCacheCleared(true);
    setTimeout(() => setCacheCleared(false), 2000);
  };

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '28px 20px 80px' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Tans 引擎与阅读设置</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            默认内置免费翻译通道，开箱即用；也可接入 DeepSeek / OpenAI / 本地 Ollama 获得更地道的技术术语翻译。
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleSave}>
          {savedNotice ? <CheckCircle2 size={16} /> : <Save size={16} />}
          {savedNotice ? '已保存' : '保存设置'}
        </button>
      </header>

      {/* Section 1: Engine & LLM */}
      <section className="card" style={{ padding: 20, marginBottom: 18 }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cpu size={18} color="#2563eb" /> 翻译引擎配置
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              首选引擎
            </label>
            <select
              className="select"
              value={settings.engine}
              onChange={(e) => update({ engine: e.target.value as EngineId })}
            >
              <option value="google">Google 翻译（免费）</option>
              <option value="microsoft">微软 Edge 翻译（免费）</option>
              <option value="mymemory">MyMemory（免费备用）</option>
              <option value="llm">AI 大模型（OpenAI 兼容）</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              失败自动回退引擎
            </label>
            <select
              className="select"
              value={settings.fallbackEngine}
              onChange={(e) =>
                update({ fallbackEngine: e.target.value as Exclude<EngineId, 'llm'> })
              }
            >
              <option value="microsoft">微软 Edge 翻译</option>
              <option value="google">Google 翻译</option>
              <option value="mymemory">MyMemory</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              目标语言
            </label>
            <select
              className="select"
              value={settings.targetLang}
              onChange={(e) => update({ targetLang: e.target.value as TargetLanguage })}
            >
              <option value="zh-CN">简体中文</option>
              <option value="zh-TW">繁体中文</option>
              <option value="ja">日本語</option>
              <option value="ko">한국어</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        {/* LLM Settings Box */}
        <div
          style={{
            padding: 14,
            borderRadius: 10,
            background: '#f8fafc',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>
            AI 大模型接口配置（兼容 DeepSeek / OpenAI / Gemini / 硅基流动 / 本地 Ollama）
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {(Object.keys(LLM_PRESETS) as LlmConfig['preset'][]).map((preset) => (
              <button
                key={preset}
                className={`btn ${settings.llm.preset === preset ? 'btn-primary' : ''}`}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => handleSelectPreset(preset)}
              >
                {LLM_PRESETS[preset].label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                API Base URL
              </label>
              <input
                className="input"
                value={settings.llm.baseUrl}
                onChange={(e) => updateLlm({ baseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                模型名称 (Model)
              </label>
              <input
                className="input"
                value={settings.llm.model}
                onChange={(e) => updateLlm({ model: e.target.value })}
                placeholder="deepseek-chat"
              />
            </div>
          </div>

          <div style={{ marginBottom: 10 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
              API Key {settings.llm.preset === 'ollama' ? '（本地 Ollama 可留空）' : '（仅保存在本机浏览器存储中）'}
            </label>
            <input
              className="input"
              type="password"
              value={settings.llm.apiKey}
              onChange={(e) => updateLlm({ apiKey: e.target.value })}
              placeholder="sk-..."
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
              技术翻译 System Prompt
            </label>
            <textarea
              className="textarea"
              rows={4}
              value={settings.llm.systemPrompt}
              onChange={(e) => updateLlm({ systemPrompt: e.target.value })}
            />
          </div>
        </div>

        {/* Test Connection */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
          <button className="btn" disabled={testing} onClick={handleTest}>
            <Zap size={15} color="#2563eb" />
            {testing ? '正在测试当前首选引擎…' : '测试当前首选引擎连通性'}
          </button>
          {testResult && (
            <span
              style={{
                fontSize: 12.5,
                color: testResult.ok ? '#047857' : '#dc2626',
              }}
            >
              {testResult.ok
                ? `✓ 连接成功 (${testResult.latencyMs}ms)：${testResult.sample}`
                : `✗ 失败：${testResult.error}`}
            </span>
          )}
        </div>
      </section>

      {/* Section 2: Reading Experience */}
      <section className="card" style={{ padding: 20, marginBottom: 18 }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sliders size={18} color="#2563eb" /> 技术网站阅读与划词体验
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              双语译文样式
            </label>
            <select
              className="select"
              value={settings.bilingualStyle}
              onChange={(e) => update({ bilingualStyle: e.target.value as BilingualStyle })}
            >
              <option value="soft">浅蓝左侧竖线 + 柔光底色（推荐）</option>
              <option value="quote">极简引用竖线</option>
              <option value="underline">轻盈虚线下划线</option>
              <option value="dim">柔和降噪纯文本</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              划词触发方式
            </label>
            <select
              className="select"
              value={settings.selectionTrigger}
              onChange={(e) =>
                update({ selectionTrigger: e.target.value as 'icon' | 'instant' })
              }
            >
              <option value="icon">选中后显示“译”图标，点击展开（不打扰阅读）</option>
              <option value="instant">选中后立即弹出翻译卡片</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13.5 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.skipCodeAndMath}
              onChange={(e) => update({ skipCodeAndMath: e.target.checked })}
            />
            自动跳过代码块与 KaTeX / MathJax 数学公式
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.showFloatingOrb}
              onChange={(e) => update({ showFloatingOrb: e.target.checked })}
            />
            显示页面右下角快捷悬浮球
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.enableSelectionPopup}
              onChange={(e) => update({ enableSelectionPopup: e.target.checked })}
            />
            开启网页划词翻译与查词卡片
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.highlightSavedVocab}
              onChange={(e) => update({ highlightSavedVocab: e.target.checked })}
            />
            在英文文章中弱高亮已收藏生词（悬停看释义）
          </label>
        </div>
      </section>

      {/* Section 3: Video Subtitles */}
      <section className="card" style={{ padding: 20, marginBottom: 18 }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Subtitles size={18} color="#2563eb" /> 英文视频双语字幕（YouTube / HTML5 视频）
        </h2>

        <div style={{ display: 'flex', gap: 20, marginBottom: 14, fontSize: 13.5 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.subtitle.enabled}
              onChange={(e) =>
                update({ subtitle: { ...settings.subtitle, enabled: e.target.checked } })
              }
            />
            默认开启视频双语字幕
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.subtitle.showOriginal}
              onChange={(e) =>
                update({ subtitle: { ...settings.subtitle, showOriginal: e.target.checked } })
              }
            />
            同时显示英文原字幕
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, fontSize: 12.5 }}>
          <div>
            <label>中文字号：{settings.subtitle.fontSize}px</label>
            <input
              type="range"
              min={14}
              max={30}
              value={settings.subtitle.fontSize}
              style={{ width: '100%' }}
              onChange={(e) =>
                update({ subtitle: { ...settings.subtitle, fontSize: Number(e.target.value) } })
              }
            />
          </div>
          <div>
            <label>距底部高度：{settings.subtitle.bottomOffset}px</label>
            <input
              type="range"
              min={20}
              max={160}
              value={settings.subtitle.bottomOffset}
              style={{ width: '100%' }}
              onChange={(e) =>
                update({
                  subtitle: { ...settings.subtitle, bottomOffset: Number(e.target.value) },
                })
              }
            />
          </div>
          <div>
            <label>背景不透明度：{Math.round(settings.subtitle.bgOpacity * 100)}%</label>
            <input
              type="range"
              min={0.2}
              max={0.95}
              step={0.05}
              value={settings.subtitle.bgOpacity}
              style={{ width: '100%' }}
              onChange={(e) =>
                update({
                  subtitle: { ...settings.subtitle, bgOpacity: Number(e.target.value) },
                })
              }
            />
          </div>
        </div>
      </section>

      {/* Section 4: Site Rules & Cache */}
      <section className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Globe size={18} color="#2563eb" /> 站点自动翻译规则与缓存
        </h2>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            className="input"
            placeholder="输入域名关键字，如 arxiv.org、news.ycombinator.com、medium.com"
            value={newRulePattern}
            onChange={(e) => setNewRulePattern(e.target.value)}
          />
          <select
            className="select"
            style={{ width: 150 }}
            value={newRuleAction}
            onChange={(e) => setNewRuleAction(e.target.value as SiteRule['action'])}
          >
            <option value="auto">总是自动翻译</option>
            <option value="never">从不自动翻译</option>
          </select>
          <button className="btn btn-primary" onClick={handleAddRule}>
            <Plus size={15} /> 添加
          </button>
        </div>

        {settings.siteRules.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {settings.siteRules.map((rule, idx) => (
              <div
                key={`${rule.pattern}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  fontSize: 13,
                }}
              >
                <span>
                  <strong>{rule.pattern}</strong> —{' '}
                  {rule.action === 'auto' ? '总是自动翻译' : '从不自动翻译'}
                </span>
                <button className="btn btn-danger" style={{ padding: '4px 8px' }} onClick={() => handleRemoveRule(idx)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            本地翻译缓存可大幅加快重复阅读速度并节省大模型 Token。
          </span>
          <button className="btn" onClick={handleClearCache}>
            {cacheCleared ? '缓存已清空 ✓' : '清空本地翻译缓存'}
          </button>
        </div>
      </section>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<OptionsApp />);
