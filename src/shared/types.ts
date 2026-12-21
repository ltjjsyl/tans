export type EngineId = 'google' | 'microsoft' | 'mymemory' | 'llm';

export type DisplayMode = 'bilingual' | 'replace';

export type BilingualStyle = 'soft' | 'underline' | 'quote' | 'dim';

export type TargetLanguage = 'zh-CN' | 'zh-TW' | 'ja' | 'ko' | 'en';

export interface LlmConfig {
  preset: 'deepseek' | 'openai' | 'siliconflow' | 'openrouter' | 'gemini' | 'ollama' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  temperature: number;
}

export interface SubtitleSettings {
  enabled: boolean;
  showOriginal: boolean;
  fontSize: number; // px
  bottomOffset: number; // px
  bgOpacity: number; // 0-1
}

export interface SiteRule {
  pattern: string; // hostname or substring
  action: 'auto' | 'never';
}

export interface TansSettings {
  engine: EngineId;
  fallbackEngine: Exclude<EngineId, 'llm'>;
  targetLang: TargetLanguage;
  displayMode: DisplayMode;
  bilingualStyle: BilingualStyle;
  showFloatingOrb: boolean;
  enableSelectionPopup: boolean;
  selectionTrigger: 'icon' | 'instant';
  highlightSavedVocab: boolean;
  skipCodeAndMath: boolean;
  llm: LlmConfig;
  subtitle: SubtitleSettings;
  siteRules: SiteRule[];
}

export interface VocabItem {
  id: string;
  word: string;
  translation: string;
  phonetic?: string;
  definition?: string;
  context?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  createdAt: number;
  reviewCount: number;
  mastered: boolean;
}

export interface TranslationRequestItem {
  id: string;
  text: string;
  context?: 'webpage' | 'subtitle' | 'pdf' | 'selection';
}

export interface TranslationResultItem {
  id: string;
  translatedText: string;
  engine: EngineId;
  cached?: boolean;
  error?: string;
}

export interface DictionaryEntry {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  meanings: Array<{
    partOfSpeech: string;
    definitions: string[];
  }>;
}

export interface PageState {
  active: boolean;
  displayMode: DisplayMode;
  translatedCount: number;
  totalBlocks: number;
  isPdfPage: boolean;
  hasVideo: boolean;
  subtitleActive: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ImageAnalyzeMode = 'translate' | 'explain';

export type RuntimeMessage =
  | {
      type: 'TRANSLATE_BATCH';
      items: TranslationRequestItem[];
      targetLang?: TargetLanguage;
      engine?: EngineId;
    }
  | {
      type: 'LOOKUP_WORD';
      word: string;
    }
  | {
      type: 'TEST_ENGINE';
      engine: EngineId;
      llm?: LlmConfig;
    }
  | {
      type: 'GET_SETTINGS';
    }
  | {
      type: 'SAVE_SETTINGS';
      settings: Partial<TansSettings>;
    }
  | {
      type: 'GET_VOCAB';
    }
  | {
      type: 'SAVE_VOCAB_ITEM';
      item: Omit<VocabItem, 'id' | 'createdAt' | 'reviewCount' | 'mastered'>;
    }
  | {
      type: 'UPDATE_VOCAB_ITEM';
      id: string;
      patch: Partial<VocabItem>;
    }
  | {
      type: 'DELETE_VOCAB_ITEM';
      id: string;
    }
  | {
      type: 'CLEAR_CACHE';
    }
  | {
      type: 'OPEN_PDF_READER';
      url?: string;
    }
  | {
      type: 'OPEN_PAGE';
      page: 'options' | 'vocab' | 'pdf-reader';
      query?: string;
    }
  // Content-script targeted messages
  | {
      type: 'TOGGLE_PAGE_TRANSLATE';
      displayMode?: DisplayMode;
    }
  | {
      type: 'SET_DISPLAY_MODE';
      displayMode: DisplayMode;
    }
  | {
      type: 'TOGGLE_SUBTITLES';
      enabled?: boolean;
    }
  | {
      type: 'GET_PAGE_STATE';
    }
  | {
      type: 'SHOW_SELECTION_TRANSLATION';
      text: string;
    }
  | {
      type: 'EXPLAIN_SENTENCE';
      text: string;
      context?: string;
    }
  | {
      type: 'SUMMARIZE_CONTENT';
      title: string;
      content: string;
      sourceType: 'webpage' | 'pdf';
    }
  | {
      type: 'CHAT_WITH_CONTENT';
      title: string;
      content: string;
      sourceType: 'webpage' | 'pdf';
      messages: ChatMessage[];
    }
  | {
      type: 'CAPTURE_VISIBLE_TAB';
    }
  | {
      type: 'ANALYZE_IMAGE';
      imageDataUrl: string;
      mode: ImageAnalyzeMode;
    }
  | {
      type: 'START_SCREENSHOT_MODE';
    }
  | {
      type: 'OPEN_SUMMARY_DRAWER';
      tab?: 'summary' | 'chat';
    }
  | {
      type: 'EXPLAIN_SELECTION_TEXT';
      text: string;
    };

export const DEFAULT_LLM_PROMPT = `You are a professional technical translator helping a Chinese developer read English technical articles, documentation, academic PDFs, and videos.
Rules:
1. Translate the English input into natural, idiomatic Simplified Chinese.
2. Preserve all code snippets, variable names, CLI flags, API identifiers, LaTeX math, and widely used English tech terms (e.g., React, Transformer, KV cache, GPU, Docker, Kubernetes, O(n log n)).
3. Return ONLY the translated text without explanations, notes, or quotes.
4. When given numbered lines like [0] ... [1] ..., preserve the exact [index] prefix for each line.`;

export const LLM_PRESETS: Record<
  LlmConfig['preset'],
  { label: string; baseUrl: string; defaultModel: string; needsKey: boolean }
> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    needsKey: true,
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    needsKey: true,
  },
  siliconflow: {
    label: '硅基流动 (SiliconFlow)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    needsKey: true,
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-001',
    needsKey: true,
  },
  gemini: {
    label: 'Google Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.0-flash',
    needsKey: true,
  },
  ollama: {
    label: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    needsKey: false,
  },
  custom: {
    label: '自定义 OpenAI 兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    needsKey: true,
  },
};

export const DEFAULT_SETTINGS: TansSettings = {
  engine: 'google',
  fallbackEngine: 'microsoft',
  targetLang: 'zh-CN',
  displayMode: 'bilingual',
  bilingualStyle: 'soft',
  showFloatingOrb: true,
  enableSelectionPopup: true,
  selectionTrigger: 'icon',
  highlightSavedVocab: true,
  skipCodeAndMath: true,
  llm: {
    preset: 'deepseek',
    baseUrl: LLM_PRESETS.deepseek.baseUrl,
    apiKey: '',
    model: LLM_PRESETS.deepseek.defaultModel,
    systemPrompt: DEFAULT_LLM_PROMPT,
    temperature: 0.2,
  },
  subtitle: {
    enabled: true,
    showOriginal: true,
    fontSize: 18,
    bottomOffset: 64,
    bgOpacity: 0.72,
  },
  siteRules: [],
};
