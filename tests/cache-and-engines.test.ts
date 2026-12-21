import { describe, expect, it } from 'vitest';
import { parseNumberedBatch } from '../src/engines/llm';
import { TranslationCache } from '../src/shared/cache';

describe('cache and LLM batch parser', () => {
  it('stores and retrieves translations with LRU semantics', () => {
    const cache = new TranslationCache(false);
    cache.set('google', 'zh-CN', 'Hello world', '你好世界');
    expect(cache.get('google', 'zh-CN', 'Hello world')).toBe('你好世界');
    expect(cache.get('microsoft', 'zh-CN', 'Hello world')).toBeNull();
  });

  it('parses numbered batch responses from LLMs accurately', () => {
    const raw = `
[0] 注意力机制是现代大语言模型的核心。
[1] 使用 KV cache 可以显著降低推理延迟。
`;
    const parsed = parseNumberedBatch(raw, 2);
    expect(parsed).toEqual([
      '注意力机制是现代大语言模型的核心。',
      '使用 KV cache 可以显著降低推理延迟。',
    ]);
  });

  it('returns null when numbered batch count does not match', () => {
    expect(parseNumberedBatch('[0] Only one line', 2)).toBeNull();
  });
});
