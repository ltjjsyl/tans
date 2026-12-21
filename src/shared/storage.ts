import { DEFAULT_SETTINGS, TansSettings, VocabItem } from './types';

const SETTINGS_KEY = 'tans_settings_v1';
const VOCAB_KEY = 'tans_vocab_v1';

function mergeSettings(raw?: Partial<TansSettings>): TansSettings {
  if (!raw) return structuredClone(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    llm: {
      ...DEFAULT_SETTINGS.llm,
      ...(raw.llm ?? {}),
    },
    subtitle: {
      ...DEFAULT_SETTINGS.subtitle,
      ...(raw.subtitle ?? {}),
    },
    siteRules: Array.isArray(raw.siteRules) ? raw.siteRules : DEFAULT_SETTINGS.siteRules,
  };
}

export async function getSettings(): Promise<TansSettings> {
  try {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    return mergeSettings(res[SETTINGS_KEY] as Partial<TansSettings> | undefined);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export async function saveSettings(patch: Partial<TansSettings>): Promise<TansSettings> {
  const current = await getSettings();
  const next = mergeSettings({
    ...current,
    ...patch,
    llm: patch.llm ? { ...current.llm, ...patch.llm } : current.llm,
    subtitle: patch.subtitle ? { ...current.subtitle, ...patch.subtitle } : current.subtitle,
    siteRules: patch.siteRules ?? current.siteRules,
  });
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (settings: TansSettings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && changes[SETTINGS_KEY]) {
      cb(mergeSettings(changes[SETTINGS_KEY].newValue as Partial<TansSettings>));
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function getVocabList(): Promise<VocabItem[]> {
  try {
    const res = await chrome.storage.local.get(VOCAB_KEY);
    const list = res[VOCAB_KEY];
    return Array.isArray(list) ? (list as VocabItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveVocabItem(
  input: Omit<VocabItem, 'id' | 'createdAt' | 'reviewCount' | 'mastered'>,
): Promise<VocabItem> {
  const list = await getVocabList();
  const normalizedWord = input.word.trim().toLowerCase();
  const existingIdx = list.findIndex((v) => v.word.trim().toLowerCase() === normalizedWord);

  if (existingIdx >= 0) {
    const updated: VocabItem = {
      ...list[existingIdx],
      translation: input.translation || list[existingIdx].translation,
      phonetic: input.phonetic || list[existingIdx].phonetic,
      definition: input.definition || list[existingIdx].definition,
      context: input.context || list[existingIdx].context,
      sourceUrl: input.sourceUrl || list[existingIdx].sourceUrl,
      sourceTitle: input.sourceTitle || list[existingIdx].sourceTitle,
    };
    list[existingIdx] = updated;
    await chrome.storage.local.set({ [VOCAB_KEY]: list });
    return updated;
  }

  const created: VocabItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    word: input.word.trim(),
    translation: input.translation.trim(),
    phonetic: input.phonetic,
    definition: input.definition,
    context: input.context,
    sourceUrl: input.sourceUrl,
    sourceTitle: input.sourceTitle,
    createdAt: Date.now(),
    reviewCount: 0,
    mastered: false,
  };
  list.unshift(created);
  await chrome.storage.local.set({ [VOCAB_KEY]: list });
  return created;
}

export async function updateVocabItem(id: string, patch: Partial<VocabItem>): Promise<VocabItem[]> {
  const list = await getVocabList();
  const next = list.map((item) => (item.id === id ? { ...item, ...patch } : item));
  await chrome.storage.local.set({ [VOCAB_KEY]: next });
  return next;
}

export async function deleteVocabItem(id: string): Promise<VocabItem[]> {
  const list = await getVocabList();
  const next = list.filter((item) => item.id !== id);
  await chrome.storage.local.set({ [VOCAB_KEY]: next });
  return next;
}
