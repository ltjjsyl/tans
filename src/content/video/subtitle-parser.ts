export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  translated?: string;
}

interface YouTubeJson3 {
  events?: Array<{
    tStartMs?: number;
    dDurationMs?: number;
    segs?: Array<{ utf8?: string }>;
  }>;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseYouTubeJson3(raw: string | YouTubeJson3): SubtitleCue[] {
  const data: YouTubeJson3 = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const events = data?.events ?? [];
  const rawCues: SubtitleCue[] = [];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (typeof ev.tStartMs !== 'number' || !Array.isArray(ev.segs)) continue;
    const text = decodeHtmlEntities(ev.segs.map((s) => s.utf8 ?? '').join(''));
    if (!text) continue;
    const startSec = ev.tStartMs / 1000;
    const durSec = Math.max(0.4, (ev.dDurationMs ?? 2500) / 1000);
    rawCues.push({
      id: `yt-${i}`,
      startSec,
      endSec: startSec + durSec,
      text,
    });
  }

  return mergeShortCues(rawCues);
}

export function parseYouTubeXml(xml: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const regex = /<text\s+start="([\d.]+)"(?:\s+dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(xml)) !== null) {
    const startSec = parseFloat(match[1]);
    const durSec = parseFloat(match[2] || '2.5');
    const text = decodeHtmlEntities(match[3].replace(/<[^>]+>/g, ''));
    if (!text || Number.isNaN(startSec)) continue;
    cues.push({
      id: `xml-${idx++}`,
      startSec,
      endSec: startSec + (Number.isNaN(durSec) ? 2.5 : durSec),
      text,
    });
  }

  return mergeShortCues(cues);
}

export function mergeShortCues(cues: SubtitleCue[]): SubtitleCue[] {
  if (cues.length <= 1) return cues;
  const merged: SubtitleCue[] = [];

  for (const cue of cues) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const gap = cue.startSec - prev.endSec;
      const prevEndsSentence = /[.!?。！？]$/.test(prev.text);
      const combinedLen = prev.text.length + 1 + cue.text.length;
      const combinedDur = cue.endSec - prev.startSec;

      if (!prevEndsSentence && gap <= 0.6 && combinedLen <= 115 && combinedDur <= 6.5) {
        prev.text = `${prev.text} ${cue.text}`.replace(/\s+/g, ' ').trim();
        prev.endSec = Math.max(prev.endSec, cue.endSec);
        continue;
      }
      // Prevent overlapping end time with next cue
      if (prev.endSec > cue.startSec) {
        prev.endSec = Math.max(prev.startSec + 0.3, cue.startSec - 0.02);
      }
    }
    merged.push({ ...cue });
  }

  return merged;
}

export function findActiveCue(cues: SubtitleCue[], timeSec: number): SubtitleCue | null {
  if (cues.length === 0) return null;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (timeSec < cue.startSec) {
      hi = mid - 1;
    } else if (timeSec > cue.endSec) {
      lo = mid + 1;
    } else {
      return cue;
    }
  }
  return null;
}
