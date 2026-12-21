import { describe, expect, it } from 'vitest';
import {
  findActiveCue,
  parseYouTubeJson3,
  parseYouTubeXml,
} from '../src/content/video/subtitle-parser';

describe('subtitle-parser', () => {
  it('parses YouTube json3 and merges fragmented auto-captions into readable sentences', () => {
    const json3 = {
      events: [
        { tStartMs: 1000, dDurationMs: 1200, segs: [{ utf8: 'Today we will' }] },
        { tStartMs: 2200, dDurationMs: 1500, segs: [{ utf8: 'build a fast parser.' }] },
        { tStartMs: 5000, dDurationMs: 2000, segs: [{ utf8: 'Let us dive in!' }] },
      ],
    };

    const cues = parseYouTubeJson3(json3);
    expect(cues).toHaveLength(2);
    expect(cues[0].text).toBe('Today we will build a fast parser.');
    expect(cues[0].startSec).toBe(1);
    expect(cues[1].text).toBe('Let us dive in!');

    expect(findActiveCue(cues, 2.5)?.text).toBe('Today we will build a fast parser.');
    expect(findActiveCue(cues, 5.5)?.text).toBe('Let us dive in!');
    expect(findActiveCue(cues, 4.2)).toBeNull();
  });

  it('parses YouTube XML captions, decodes HTML entities, and merges short fragments', () => {
    const xml = `
      <transcript>
        <text start="0.5" dur="2.0">React &amp; TypeScript</text>
        <text start="2.7" dur="2.0">make it &quot;easy&quot;.</text>
        <text start="5.5" dur="2.0">Next sentence starts here.</text>
      </transcript>
    `;
    const cues = parseYouTubeXml(xml);
    expect(cues).toHaveLength(2);
    expect(cues[0].text).toBe('React & TypeScript make it "easy".');
    expect(cues[1].text).toBe('Next sentence starts here.');
  });
});
