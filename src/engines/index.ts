import { TranslationCache } from '../shared/cache';
import {
  EngineId,
  LlmConfig,
  TansSettings,
  TargetLanguage,
  TranslationRequestItem,
  TranslationResultItem,
} from '../shared/types';
import { translateWithGoogle } from './google';
import { translateWithLlm } from './llm';
import { translateWithMicrosoft } from './microsoft';
import { translateWithMyMemory } from './mymemory';

export const translationCache = new TranslationCache(true);

async function dispatchEngine(
  engine: EngineId,
  texts: string[],
  targetLang: TargetLanguage,
  llm: LlmConfig,
): Promise<string[]> {
  switch (engine) {
    case 'google':
      return translateWithGoogle(texts, targetLang);
    case 'microsoft':
      return translateWithMicrosoft(texts, targetLang);
    case 'mymemory':
      return translateWithMyMemory(texts, targetLang);
    case 'llm':
      return translateWithLlm(texts, targetLang, llm);
    default:
      return translateWithGoogle(texts, targetLang);
  }
}

function buildEngineChain(primary: EngineId, fallback: Exclude<EngineId, 'llm'>): EngineId[] {
  const candidates: EngineId[] = [primary, fallback, 'google', 'microsoft', 'mymemory'];
  const seen = new Set<EngineId>();
  const chain: EngineId[] = [];
  for (const c of candidates) {
    if (!seen.has(c)) {
      seen.add(c);
      chain.push(c);
    }
  }
  return chain;
}

export async function translateBatch(
  items: TranslationRequestItem[],
  settings: TansSettings,
  overrideEngine?: EngineId,
  overrideLang?: TargetLanguage,
): Promise<TranslationResultItem[]> {
  if (items.length === 0) return [];
  await translationCache.ensureLoaded();

  const primaryEngine = overrideEngine ?? settings.engine;
  const targetLang = overrideLang ?? settings.targetLang;
  const results = new Map<string, TranslationResultItem>();
  const uncached: TranslationRequestItem[] = [];

  for (const item of items) {
    const clean = item.text.trim();
    if (!clean) {
      results.set(item.id, { id: item.id, translatedText: '', engine: primaryEngine, cached: true });
      continue;
    }
    const cached = translationCache.get(primaryEngine, targetLang, clean);
    if (cached !== null) {
      results.set(item.id, {
        id: item.id,
        translatedText: cached,
        engine: primaryEngine,
        cached: true,
      });
    } else {
      uncached.push({ ...item, text: clean });
    }
  }

  if (uncached.length > 0) {
    // Chunk into batches of 10 (or smaller for long paragraphs)
    const chunks: TranslationRequestItem[][] = [];
    let currentChunk: TranslationRequestItem[] = [];
    let currentLen = 0;

    for (const item of uncached) {
      if (currentChunk.length >= 10 || (currentChunk.length > 0 && currentLen + item.text.length > 2600)) {
        chunks.push(currentChunk);
        currentChunk = [];
        currentLen = 0;
      }
      currentChunk.push(item);
      currentLen += item.text.length;
    }
    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }

    const chain = buildEngineChain(primaryEngine, settings.fallbackEngine);

    for (const chunk of chunks) {
      const texts = chunk.map((c) => c.text);
      let translated: string[] | null = null;
      let usedEngine: EngineId = primaryEngine;
      let lastError = '';

      for (const eng of chain) {
        try {
          const out = await dispatchEngine(eng, texts, targetLang, settings.llm);
          if (out.length === texts.length && out.some((s) => s.length > 0)) {
            translated = out;
            usedEngine = eng;
            break;
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }
      }

      if (translated) {
        for (let i = 0; i < chunk.length; i++) {
          const t = translated[i] || '';
          if (t) {
            translationCache.set(usedEngine, targetLang, chunk[i].text, t);
            if (usedEngine !== primaryEngine) {
              // Also store under primary only if not LLM (so user doesn't permanently cache fallback over LLM)
              if (primaryEngine !== 'llm') {
                translationCache.set(primaryEngine, targetLang, chunk[i].text, t);
              }
            }
          }
          results.set(chunk[i].id, {
            id: chunk[i].id,
            translatedText: t,
            engine: usedEngine,
            cached: false,
          });
        }
      } else {
        for (const item of chunk) {
          results.set(item.id, {
            id: item.id,
            translatedText: '',
            engine: primaryEngine,
            error: lastError || '翻译失败，请检查网络或引擎配置',
          });
        }
      }
    }
  }

  return items.map(
    (item) =>
      results.get(item.id) ?? {
        id: item.id,
        translatedText: '',
        engine: primaryEngine,
        error: 'Unknown translation error',
      },
  );
}

export async function testEngineConnection(
  engine: EngineId,
  llm: LlmConfig,
  targetLang: TargetLanguage = 'zh-CN',
): Promise<{ ok: boolean; sample?: string; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const out = await dispatchEngine(
      engine,
      ['Attention is all you need for fast technical reading.'],
      targetLang,
      llm,
    );
    return {
      ok: true,
      sample: out[0],
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
