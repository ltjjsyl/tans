import { TargetLanguage } from '../shared/types';

function mapLang(lang: TargetLanguage): string {
  if (lang === 'zh-CN') return 'zh-CN';
  if (lang === 'zh-TW') return 'zh-TW';
  return lang;
}

export async function translateWithMyMemory(
  texts: string[],
  targetLang: TargetLanguage,
): Promise<string[]> {
  const tl = mapLang(targetLang);
  const results: string[] = [];

  for (const text of texts) {
    const truncated = text.slice(0, 480); // MyMemory free query limit ~500 chars
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      truncated,
    )}&langpair=${encodeURIComponent(`en|${tl}`)}`;

    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) {
      throw new Error(`MyMemory HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      responseData?: { translatedText?: string };
      responseStatus?: number;
    };
    const translated = data?.responseData?.translatedText?.trim();
    if (!translated) {
      throw new Error('MyMemory returned empty translation');
    }
    results.push(translated);
  }

  return results;
}
