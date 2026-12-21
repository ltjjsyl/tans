import { DEFAULT_LLM_PROMPT, LlmConfig, TargetLanguage } from '../shared/types';

const LANG_NAMES: Record<TargetLanguage, string> = {
  'zh-CN': 'Simplified Chinese',
  'zh-TW': 'Traditional Chinese',
  ja: 'Japanese',
  ko: 'Korean',
  en: 'English',
};

function buildEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

export function parseNumberedBatch(raw: string, expectedCount: number): string[] | null {
  const lines = raw.trim().split('\n');
  const map = new Map<number, string>();
  let currentIdx: number | null = null;

  for (const line of lines) {
    const match = line.match(/^\s*\[(\d+)\]\s*(.*)$/);
    if (match) {
      const idx = Number(match[1]);
      if (idx >= 0 && idx < expectedCount) {
        currentIdx = idx;
        map.set(idx, match[2].trim());
        continue;
      }
    }
    if (currentIdx !== null && line.trim().length > 0) {
      const prev = map.get(currentIdx) ?? '';
      map.set(currentIdx, prev ? `${prev}\n${line.trim()}` : line.trim());
    }
  }

  if (map.size !== expectedCount) {
    return null;
  }

  const out: string[] = [];
  for (let i = 0; i < expectedCount; i++) {
    out.push(map.get(i) ?? '');
  }
  return out;
}

async function callChatCompletion(
  llm: LlmConfig,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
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
      temperature: llm.temperature ?? 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('LLM returned empty response');
  }
  return content;
}

export async function translateWithLlm(
  texts: string[],
  targetLang: TargetLanguage,
  llm: LlmConfig,
): Promise<string[]> {
  if (texts.length === 0) return [];
  if (!llm.baseUrl.trim() || !llm.model.trim()) {
    throw new Error('LLM Base URL 或模型名称未配置');
  }
  if (llm.preset !== 'ollama' && !llm.apiKey.trim()) {
    throw new Error('请先在设置页填写大模型 API Key');
  }

  const targetName = LANG_NAMES[targetLang] ?? 'Simplified Chinese';
  const systemPrompt = `${llm.systemPrompt || DEFAULT_LLM_PROMPT}\nTarget language: ${targetName}.`;

  if (texts.length === 1) {
    const out = await callChatCompletion(llm, systemPrompt, texts[0]);
    return [out];
  }

  // Batch with numbered lines to share context & cut token overhead
  const userPrompt = texts.map((t, i) => `[${i}] ${t.replace(/\n+/g, ' ')}`).join('\n');
  const raw = await callChatCompletion(llm, systemPrompt, userPrompt);
  const parsed = parseNumberedBatch(raw, texts.length);
  if (parsed) {
    return parsed;
  }

  // Fallback to individual translation if the model broke numbering
  const results: string[] = [];
  for (const text of texts) {
    results.push(await callChatCompletion(llm, systemPrompt, text));
  }
  return results;
}
