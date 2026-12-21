import { DictionaryEntry } from '../shared/types';

export async function lookupEnglishWord(word: string): Promise<DictionaryEntry | null> {
  const cleaned = word.trim().toLowerCase().replace(/^[^a-z]+|[^a-z-]+$/g, '');
  if (!cleaned || cleaned.includes(' ') || cleaned.length > 40) {
    return null;
  }

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleaned)}`,
    );
    if (!res.ok) return null;

    const data = (await res.json()) as Array<{
      word?: string;
      phonetic?: string;
      phonetics?: Array<{ text?: string; audio?: string }>;
      meanings?: Array<{
        partOfSpeech?: string;
        definitions?: Array<{ definition?: string }>;
      }>;
    }>;

    const first = data?.[0];
    if (!first) return null;

    const phonetic =
      first.phonetic || first.phonetics?.find((p) => p.text)?.text || undefined;
    const audioUrl = first.phonetics?.find((p) => p.audio && p.audio.startsWith('http'))?.audio;

    const meanings = (first.meanings ?? []).slice(0, 3).map((m) => ({
      partOfSpeech: m.partOfSpeech ?? '',
      definitions: (m.definitions ?? [])
        .slice(0, 2)
        .map((d) => d.definition ?? '')
        .filter(Boolean),
    }));

    return {
      word: first.word || cleaned,
      phonetic,
      audioUrl,
      meanings,
    };
  } catch {
    return null;
  }
}
