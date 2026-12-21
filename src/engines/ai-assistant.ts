import { ChatMessage, ImageAnalyzeMode, LlmConfig, TargetLanguage } from '../shared/types';

export interface AiAssistResult {
  ok: boolean;
  content?: string;
  model?: string;
  needsConfig?: boolean;
  error?: string;
}

const LANG_LABELS: Record<TargetLanguage, string> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  en: 'English',
};

function buildEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

function validateLlmConfig(llm: LlmConfig): AiAssistResult | null {
  if (!llm.baseUrl.trim() || !llm.model.trim()) {
    return {
      ok: false,
      needsConfig: true,
      error: '尚未配置 AI 大模型接口（Base URL 或模型名称为空），请在设置页配置 DeepSeek / OpenAI / Gemini / 本地 Ollama。',
    };
  }
  if (llm.preset !== 'ollama' && !llm.apiKey.trim()) {
    return {
      ok: false,
      needsConfig: true,
      error: '此 AI 功能需要配置大模型 API Key（支持 OpenAI、Gemini、DeepSeek、硅基流动或免费的本地 Ollama）。',
    };
  }
  return null;
}

type LlmMessagePayload = {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >;
};

async function callLlmMessages(
  llm: LlmConfig,
  messages: LlmMessagePayload[],
  maxTokens = 1000,
): Promise<AiAssistResult> {
  const validationErr = validateLlmConfig(llm);
  if (validationErr) return validationErr;

  try {
    const endpoint = buildEndpoint(llm.baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (llm.apiKey.trim()) {
      headers.Authorization = `Bearer ${llm.apiKey.trim()}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: llm.model.trim(),
        temperature: 0.3,
        max_tokens: maxTokens,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: `大模型请求失败 (HTTP ${res.status}): ${errText.slice(0, 180)}`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return { ok: false, error: '大模型返回内容为空' };
    }
    return { ok: true, content, model: llm.model.trim() };
  } catch (err) {
    return {
      ok: false,
      error: `网络或接口错误：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function explainSentence(
  text: string,
  context: string | undefined,
  llm: LlmConfig,
  targetLang: TargetLanguage = 'zh-CN',
): Promise<AiAssistResult> {
  const cleanText = text.trim().slice(0, 1600);
  if (!cleanText) {
    return { ok: false, error: '请先选中需要拆解的英文句子' };
  }

  const lang = LANG_LABELS[targetLang] ?? '简体中文';
  const systemPrompt = `你是一位擅长辅导中国开发者阅读英文技术文档与学术论文的英语导师。请使用${lang}，用清晰、简洁的 Markdown 结构拆解用户选中的英文句子或段落：

### 核心大意
用一两句通俗的${lang}讲透这句话到底在表达什么。

### 句子骨架
拆出主干（主语 + 谓语 + 宾语/表语），并列出关键从句或修饰成分的作用，帮助英语基础薄弱的读者看懂句式。

### 难点词与技术术语
列出 2~5 个最关键的生词、短语或专业术语，给出在当前语境下的精准含义。

要求：直奔主题，不要寒暄，保留代码标识符和专有名词。`;

  const userPrompt = context
    ? `需要拆解的英文：\n${cleanText}\n\n所在上下文：\n${context.slice(0, 800)}`
    : `需要拆解的英文：\n${cleanText}`;

  return callLlmMessages(
    llm,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    900,
  );
}

export function truncateForSummary(content: string, maxChars = 11000): string {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (normalized.length <= maxChars) return normalized;
  const head = normalized.slice(0, Math.floor(maxChars * 0.78));
  const tail = normalized.slice(-Math.floor(maxChars * 0.2));
  return `${head}\n\n[... 中间部分已截断 ...]\n\n${tail}`;
}

export async function summarizeContent(
  title: string,
  content: string,
  sourceType: 'webpage' | 'pdf',
  llm: LlmConfig,
  targetLang: TargetLanguage = 'zh-CN',
): Promise<AiAssistResult> {
  const prepared = truncateForSummary(content);
  if (prepared.length < 40) {
    return { ok: false, error: '当前页面可提取的正文内容过少，无法生成有效总结。' };
  }

  const lang = LANG_LABELS[targetLang] ?? '简体中文';
  const docKind = sourceType === 'pdf' ? 'PDF 论文/技术文档页面' : '英文技术网页';
  const systemPrompt = `你是一位资深技术编辑，帮助英语阅读较慢的开发者快速把握${docKind}的核心内容。请使用${lang}输出结构化 Markdown 总结：

### 一句话结论 (TL;DR)
用 1~2 句话概括核心结论或价值。

### 核心要点
用 3~6 条精炼的要点概括关键信息、方法、步骤或结论。

### 关键术语 / 概念
列出文中出现频率高或较难理解的 2~4 个英文技术术语并简短解释。

要求：忠实于原文，不编造信息，保留专有名词与关键数据。`;

  const userPrompt = `标题：${title || '未命名文档'}\n\n正文内容：\n${prepared}`;
  return callLlmMessages(
    llm,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    1100,
  );
}

export async function analyzeImageRegion(
  imageDataUrl: string,
  mode: ImageAnalyzeMode,
  llm: LlmConfig,
  targetLang: TargetLanguage = 'zh-CN',
): Promise<AiAssistResult> {
  if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
    return { ok: false, error: '截图数据无效，请重新框选区域。' };
  }

  const lang = LANG_LABELS[targetLang] ?? '简体中文';
  const prompt =
    mode === 'translate'
      ? `请识别这张截图中的所有英文文字、公式或代码标签，并按以下 Markdown 结构用${lang}输出：

### 原文提取 (OCR)
尽量还原图中的关键英文文字（代码或公式用反引号包裹）。

### 中文翻译
准确、自然地翻译成${lang}，保留常见技术专有名词。`
      : `你是一位资深技术导师。请仔细阅读这张截图（可能是英文视频 PPT、论文架构图、数据表格、数学公式或终端报错），用${lang}按以下 Markdown 结构精讲：

### 图片核心含义
用 1~2 句话说明这张图/PPT/公式在讲什么。

### 关键信息与中文翻译
把图中的核心英文标注、步骤或数据翻译并梳理清楚。

### 深入解读
用通俗易懂的方式解释其中的技术原理、数据流向或结论。`;

  const res = await callLlmMessages(
    llm,
    [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      },
    ],
    1200,
  );

  if (!res.ok && res.error && /image|vision|multimodal|content/i.test(res.error)) {
    return {
      ...res,
      error: `${res.error}\n提示：截图翻译/图表精讲需要支持视觉（Vision）的模型，如 GPT-4o-mini、Gemini 2.0 Flash、Qwen2.5-VL 或本地 Ollama LLaVA/Qwen2.5-VL。`,
    };
  }
  return res;
}

export async function chatWithContext(
  title: string,
  content: string,
  sourceType: 'webpage' | 'pdf',
  history: ChatMessage[],
  llm: LlmConfig,
  targetLang: TargetLanguage = 'zh-CN',
): Promise<AiAssistResult> {
  if (!history.length) {
    return { ok: false, error: '请输入要追问的问题' };
  }
  const prepared = truncateForSummary(content, 10000);
  const lang = LANG_LABELS[targetLang] ?? '简体中文';
  const docKind = sourceType === 'pdf' ? 'PDF 文档页面' : '技术网页';

  const systemPrompt = `你是一位耐心、专业的技术阅读助手。用户正在阅读一篇英文${docKind}，请基于以下原文内容，使用${lang}清晰回答用户的追问。
要求：
1. 优先依据原文作答；若需要补充背景知识，请简要说明。
2. 保留关键英文术语与代码标识符，用 Markdown 条理清晰地表达。

【当前文档标题】${title || '未命名文档'}
【当前文档正文】
${prepared || '(正文较少，请结合用户问题尽力解答)'}`;

  const recentHistory = history.slice(-10).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  return callLlmMessages(
    llm,
    [{ role: 'system', content: systemPrompt }, ...recentHistory],
    1100,
  );
}
