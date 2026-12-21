import { EngineId, TargetLanguage } from './types';

const CACHE_STORAGE_KEY = 'tans_translation_cache_v1';
const MAX_ENTRIES = 1500;

interface CacheEntry {
  v: string; // translated text
  e: EngineId;
  t: number; // timestamp
}

export function hashText(text: string): string {
  // Fast FNV-1a 32-bit hash for compact cache keys
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function makeCacheKey(engine: EngineId, targetLang: TargetLanguage, text: string): string {
  return `${engine}:${targetLang}:${text.length}:${hashText(text)}`;
}

export class TranslationCache {
  private map = new Map<string, CacheEntry>();
  private loaded = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private useStorage: boolean;

  constructor(useStorage = true) {
    this.useStorage = useStorage && typeof chrome !== 'undefined' && !!chrome.storage?.local;
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded || !this.useStorage) {
      this.loaded = true;
      return;
    }
    try {
      const res = await chrome.storage.local.get(CACHE_STORAGE_KEY);
      const raw = res[CACHE_STORAGE_KEY] as Record<string, CacheEntry> | undefined;
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (v && typeof v.v === 'string') {
            this.map.set(k, v);
          }
        }
      }
    } catch {
      // Ignore storage read failures
    }
    this.loaded = true;
  }

  get(engine: EngineId, targetLang: TargetLanguage, text: string): string | null {
    const key = makeCacheKey(engine, targetLang, text);
    const entry = this.map.get(key);
    if (!entry) return null;
    // Refresh LRU order
    this.map.delete(key);
    entry.t = Date.now();
    this.map.set(key, entry);
    return entry.v;
  }

  set(engine: EngineId, targetLang: TargetLanguage, text: string, translatedText: string): void {
    const key = makeCacheKey(engine, targetLang, text);
    if (this.map.has(key)) {
      this.map.delete(key);
    }
    this.map.set(key, { v: translatedText, e: engine, t: Date.now() });

    while (this.map.size > MAX_ENTRIES) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      } else {
        break;
      }
    }

    this.schedulePersist();
  }

  async clear(): Promise<void> {
    this.map.clear();
    if (this.useStorage) {
      try {
        await chrome.storage.local.remove(CACHE_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }

  size(): number {
    return this.map.size;
  }

  private schedulePersist(): void {
    if (!this.useStorage) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      const obj: Record<string, CacheEntry> = {};
      for (const [k, v] of this.map.entries()) {
        obj[k] = v;
      }
      chrome.storage.local.set({ [CACHE_STORAGE_KEY]: obj }).catch(() => {});
    }, 1200);
  }
}
