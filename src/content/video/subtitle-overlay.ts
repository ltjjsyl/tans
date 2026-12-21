import { sendRuntimeMessage } from '../../shared/messaging';
import { TansSettings, TranslationResultItem } from '../../shared/types';
import {
  findActiveCue,
  parseYouTubeJson3,
  parseYouTubeXml,
  SubtitleCue,
} from './subtitle-parser';

export class SubtitleOverlay {
  private settings: TansSettings;
  private enabled: boolean;
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private box: HTMLDivElement | null = null;
  private origLine: HTMLDivElement | null = null;
  private transLine: HTMLDivElement | null = null;
  private toggleBtn: HTMLButtonElement | null = null;

  private cues: SubtitleCue[] = [];
  private translatingIds = new Set<string>();
  private lastVideoId = '';
  private lastDomCaption = '';
  private domCaptionCache = new Map<string, string>();
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private domObserver: MutationObserver | null = null;

  constructor(settings: TansSettings) {
    this.settings = settings;
    this.enabled = settings.subtitle.enabled;
    this.init();
  }

  updateSettings(settings: TansSettings): void {
    this.settings = settings;
    this.enabled = settings.subtitle.enabled;
    this.applyStyles();
    if (!this.enabled) {
      this.hideSubtitleBox();
    }
  }

  isActive(): boolean {
    return this.enabled && this.hasVideo();
  }

  hasVideo(): boolean {
    return !!document.querySelector('video');
  }

  toggle(force?: boolean): boolean {
    this.enabled = typeof force === 'boolean' ? force : !this.enabled;
    if (this.toggleBtn) {
      this.toggleBtn.textContent = this.enabled ? 'Tans 双语字幕: 开' : 'Tans 双语字幕: 关';
      this.toggleBtn.classList.toggle('off', !this.enabled);
    }
    if (!this.enabled) {
      this.hideSubtitleBox();
    }
    return this.enabled;
  }

  private init(): void {
    const isYouTube = /(^|\.)youtube\.com$/i.test(location.hostname);

    window.addEventListener('message', (e) => {
      if (e.data?.source !== 'tans-yt-hook') return;
      if (e.data.type === 'TIMEDTEXT_CAPTURED' && typeof e.data.body === 'string') {
        this.handleTimedTextPayload(e.data.body);
      } else if (e.data.type === 'TRACK_DISCOVERED' && typeof e.data.baseUrl === 'string') {
        if (e.data.videoId && e.data.videoId === this.lastVideoId && this.cues.length > 0) {
          return;
        }
        this.lastVideoId = e.data.videoId || location.href;
        this.fetchTrack(e.data.baseUrl);
      }
    });

    document.addEventListener('fullscreenchange', () => {
      this.reparentOverlay();
    });

    // Periodic check for video element & subtitle sync
    this.syncTimer = setInterval(() => {
      const video = this.findMainVideo();
      if (!video) return;

      if (!this.host) {
        this.mountOverlay();
        if (isYouTube) {
          window.postMessage({ source: 'tans-content', type: 'REQUEST_YT_TRACKS' }, '*');
          this.observeYouTubeDomCaptions();
        } else {
          this.attachHtml5TextTracks(video);
        }
      }

      if (!this.enabled) return;

      if (this.cues.length > 0) {
        const now = video.currentTime;
        const active = findActiveCue(this.cues, now);
        if (active) {
          this.ensureWindowTranslated(active);
          this.renderCue(active.text, active.translated || '…');
        } else {
          this.hideSubtitleBox();
        }
      }
    }, 180);
  }

  private findMainVideo(): HTMLVideoElement | null {
    const videos = Array.from(document.querySelectorAll('video'));
    if (videos.length === 0) return null;
    return (
      videos.find((v) => v.offsetWidth >= 300 && v.offsetHeight >= 180) ||
      videos[0]
    );
  }

  private mountOverlay(): void {
    this.host = document.createElement('div');
    this.host.setAttribute('data-tans-ui', 'subtitle');
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.id = 'tans-sub-style';
    this.shadow.appendChild(style);

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.className = `pill ${this.enabled ? '' : 'off'}`;
    this.toggleBtn.textContent = this.enabled ? 'Tans 双语字幕: 开' : 'Tans 双语字幕: 关';
    this.toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });

    this.box = document.createElement('div');
    this.box.className = 'sub-box';
    this.box.style.display = 'none';

    this.transLine = document.createElement('div');
    this.transLine.className = 'line-trans';

    this.origLine = document.createElement('div');
    this.origLine.className = 'line-orig';

    this.box.appendChild(this.transLine);
    this.box.appendChild(this.origLine);

    this.shadow.appendChild(this.toggleBtn);
    this.shadow.appendChild(this.box);

    this.applyStyles();
    this.reparentOverlay();
  }

  private reparentOverlay(): void {
    if (!this.host) return;
    const container =
      document.fullscreenElement ||
      document.querySelector('#movie_player') ||
      this.findMainVideo()?.parentElement ||
      document.body;

    if (container && this.host.parentElement !== container) {
      if (container instanceof HTMLElement && getComputedStyle(container).position === 'static') {
        container.style.position = 'relative';
      }
      container.appendChild(this.host);
    }
  }

  private applyStyles(): void {
    const style = this.shadow?.querySelector('#tans-sub-style');
    if (!style) return;
    const { fontSize, bottomOffset, bgOpacity, showOriginal } = this.settings.subtitle;

    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
      :host {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 2147483640;
      }
      .pill {
        position: absolute;
        top: 12px;
        right: 12px;
        pointer-events: auto;
        border: 1px solid rgba(255,255,255,0.22);
        background: rgba(15, 23, 42, 0.72);
        color: #f8fafc;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        backdrop-filter: blur(6px);
        opacity: 0.75;
        transition: opacity 0.15s ease;
      }
      .pill:hover { opacity: 1; }
      .pill.off { background: rgba(71, 85, 105, 0.65); color: #cbd5e1; }
      .sub-box {
        position: absolute;
        left: 50%;
        bottom: ${bottomOffset}px;
        transform: translateX(-50%);
        max-width: 82%;
        padding: 8px 16px;
        border-radius: 10px;
        background: rgba(10, 14, 24, ${bgOpacity});
        backdrop-filter: blur(4px);
        text-align: center;
        pointer-events: auto;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
      }
      .line-trans {
        color: #ffffff;
        font-size: ${fontSize}px;
        font-weight: 600;
        line-height: 1.45;
        text-shadow: 0 1px 3px rgba(0,0,0,0.8);
      }
      .line-orig {
        display: ${showOriginal ? 'block' : 'none'};
        margin-top: 3px;
        color: #cbd5e1;
        font-size: ${Math.max(12, Math.round(fontSize * 0.78))}px;
        line-height: 1.35;
        text-shadow: 0 1px 2px rgba(0,0,0,0.8);
      }
    `;
  }

  private async fetchTrack(baseUrl: string): Promise<void> {
    try {
      const url = baseUrl.includes('fmt=json3') ? baseUrl : `${baseUrl}&fmt=json3`;
      const res = await fetch(url);
      if (!res.ok) return;
      const body = await res.text();
      this.handleTimedTextPayload(body);
    } catch {
      // Fallback to DOM observer
    }
  }

  private handleTimedTextPayload(body: string): void {
    try {
      let parsed: SubtitleCue[] = [];
      if (body.trim().startsWith('{')) {
        parsed = parseYouTubeJson3(body);
      } else if (body.includes('<text')) {
        parsed = parseYouTubeXml(body);
      }
      if (parsed.length > 0) {
        this.cues = parsed;
        this.translatingIds.clear();
        // Pre-translate first 12 cues immediately
        this.translateCueSlice(0, 12);
      }
    } catch {
      // Ignore parse errors
    }
  }

  private ensureWindowTranslated(activeCue: SubtitleCue): void {
    const idx = this.cues.indexOf(activeCue);
    if (idx < 0) return;
    this.translateCueSlice(idx, idx + 15);
  }

  private async translateCueSlice(startIdx: number, endIdx: number): Promise<void> {
    const batch: SubtitleCue[] = [];
    for (let i = startIdx; i < Math.min(endIdx, this.cues.length); i++) {
      const cue = this.cues[i];
      if (!cue.translated && !this.translatingIds.has(cue.id)) {
        this.translatingIds.add(cue.id);
        batch.push(cue);
      }
    }
    if (batch.length === 0) return;

    try {
      const res = await sendRuntimeMessage<{ ok: boolean; results?: TranslationResultItem[] }>({
        type: 'TRANSLATE_BATCH',
        items: batch.map((c) => ({ id: c.id, text: c.text, context: 'subtitle' })),
      });
      if (res?.ok && Array.isArray(res.results)) {
        const byId = new Map(res.results.map((r) => [r.id, r.translatedText]));
        for (const cue of batch) {
          const t = byId.get(cue.id);
          if (t) cue.translated = t;
          this.translatingIds.delete(cue.id);
        }
      } else {
        for (const cue of batch) this.translatingIds.delete(cue.id);
      }
    } catch {
      for (const cue of batch) this.translatingIds.delete(cue.id);
    }
  }

  // Fallback for YouTube when timedtext isn't available or user switched tracks
  private observeYouTubeDomCaptions(): void {
    if (this.domObserver) return;
    const player = document.querySelector('#movie_player');
    if (!player) return;

    this.domObserver = new MutationObserver(() => {
      if (!this.enabled || this.cues.length > 0) return;
      const segments = Array.from(player.querySelectorAll('.ytp-caption-segment'));
      const text = segments
        .map((s) => s.textContent?.trim() ?? '')
        .filter(Boolean)
        .join(' ')
        .trim();
      if (!text) {
        this.hideSubtitleBox();
        return;
      }
      if (text === this.lastDomCaption) return;
      this.lastDomCaption = text;
      this.translateLiveLine(text);
    });

    this.domObserver.observe(player, { childList: true, subtree: true, characterData: true });
  }

  // Generic HTML5 <video> <track> cuechange support (Coursera, Udemy, Vimeo, etc.)
  private attachHtml5TextTracks(video: HTMLVideoElement): void {
    const tracks = Array.from(video.textTracks || []);
    for (const track of tracks) {
      track.addEventListener('cuechange', () => {
        if (!this.enabled || this.cues.length > 0) return;
        const active = track.activeCues;
        if (!active || active.length === 0) {
          this.hideSubtitleBox();
          return;
        }
        const text = Array.from(active)
          .map((c) => (c as VTTCue).text || '')
          .join(' ')
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (text && text !== this.lastDomCaption) {
          this.lastDomCaption = text;
          this.translateLiveLine(text);
        }
      });
    }
  }

  private async translateLiveLine(text: string): Promise<void> {
    const cached = this.domCaptionCache.get(text);
    if (cached) {
      this.renderCue(text, cached);
      return;
    }
    this.renderCue(text, '…');
    try {
      const res = await sendRuntimeMessage<{ ok: boolean; results?: TranslationResultItem[] }>({
        type: 'TRANSLATE_BATCH',
        items: [{ id: 'live', text, context: 'subtitle' }],
      });
      const translated = res?.results?.[0]?.translatedText;
      if (translated) {
        this.domCaptionCache.set(text, translated);
        if (this.lastDomCaption === text) {
          this.renderCue(text, translated);
        }
      }
    } catch {
      // Ignore
    }
  }

  private renderCue(original: string, translated: string): void {
    if (!this.box || !this.origLine || !this.transLine) return;
    this.transLine.textContent = translated;
    this.origLine.textContent = original;
    this.box.style.display = 'block';
  }

  private hideSubtitleBox(): void {
    if (this.box) {
      this.box.style.display = 'none';
    }
  }
}
