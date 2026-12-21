import { TargetLanguage } from '../shared/types';

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

function mapLang(lang: TargetLanguage): string {
  if (lang === 'zh-CN') return 'zh-Hans';
  if (lang === 'zh-TW') return 'zh-Hant';
  return lang;
}

async function getEdgeToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }
  const res = await fetch('https://edge.microsoft.com/translate/auth', { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Microsoft Edge auth HTTP ${res.status}`);
  }
  const token = (await res.text()).trim();
  if (!token) {
    throw new Error('Empty Microsoft Edge auth token');
  }
  cachedToken = token;
  tokenExpiresAt = Date.now() + 8 * 60 * 1000; // 8 min cache
  return token;
}

export async function translateWithMicrosoft(
  texts: string[],
  targetLang: TargetLanguage,
): Promise<string[]> {
  if (texts.length === 0) return [];
  const token = await getEdgeToken();
  const tl = mapLang(targetLang);

  const url = `https://api-edge.cognitive.microsofttranslator.com/translate?from=&to=${encodeURIComponent(
    tl,
  )}&api-version=3.0&includeSentenceLength=true`;

  const body = texts.map((text) => ({ Text: text }));
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 401) {
    // Token expired; refresh once
    cachedToken = null;
    tokenExpiresAt = 0;
    const freshToken = await getEdgeToken();
    const retry = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!retry.ok) {
      throw new Error(`Microsoft Translate HTTP ${retry.status}`);
    }
    const retryData = (await retry.json()) as Array<{ translations?: Array<{ text: string }> }>;
    return retryData.map((item) => item.translations?.[0]?.text?.trim() ?? '');
  }

  if (!res.ok) {
    throw new Error(`Microsoft Translate HTTP ${res.status}`);
  }

  const data = (await res.json()) as Array<{ translations?: Array<{ text: string }> }>;
  if (!Array.isArray(data) || data.length !== texts.length) {
    throw new Error('Microsoft Translate returned mismatched array length');
  }
  return data.map((item) => item.translations?.[0]?.text?.trim() ?? '');
}
