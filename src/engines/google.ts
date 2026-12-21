import { TargetLanguage } from '../shared/types';

const BATCH_SEP = '\n@@TANS_SEP@@\n';

function mapLang(lang: TargetLanguage): string {
  return lang;
}

async function translateSingle(text: string, targetLang: TargetLanguage): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
    mapLang(targetLang),
  )}&dt=t&q=${encodeURIComponent(text)}`;

  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Google Translate HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown[];
  const segments = data?.[0];
  if (!Array.isArray(segments)) {
    throw new Error('Google Translate returned unexpected payload');
  }
  return segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
    .trim();
}

export async function translateWithGoogle(
  texts: string[],
  targetLang: TargetLanguage,
): Promise<string[]> {
  if (texts.length === 0) return [];
  if (texts.length === 1) {
    return [await translateSingle(texts[0], targetLang)];
  }

  // Try batching short chunks to cut HTTP round-trips
  const combined = texts.join(BATCH_SEP);
  if (combined.length <= 3200) {
    try {
      const joinedResult = await translateSingle(combined, targetLang);
      const parts = joinedResult.split(/\s*@@\s*TANS_SEP\s*@@\s*/i);
      if (parts.length === texts.length) {
        return parts.map((p) => p.trim());
      }
    } catch {
      // Fall through to individual translation
    }
  }

  // Fallback to parallel individual calls with small concurrency
  const results: string[] = new Array(texts.length);
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < texts.length) {
      const idx = cursor++;
      results[idx] = await translateSingle(texts[idx], targetLang);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, texts.length) }, worker));
  return results;
}
