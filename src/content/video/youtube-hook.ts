// Runs in YouTube MAIN world to discover caption tracks and intercept timedtext responses

interface YtCaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
  name?: { simpleText?: string };
}

(function initYouTubeHook() {
  const MSG_SOURCE = 'tans-yt-hook';

  function postTracksFromPlayerResponse(resp: unknown) {
    try {
      const r = resp as {
        videoDetails?: { videoId?: string };
        captions?: {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: YtCaptionTrack[];
          };
        };
      };
      const tracks = r?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (!Array.isArray(tracks) || tracks.length === 0) return;

      // Prefer manual English, then auto English, then first non-Chinese track
      const chosen =
        tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ||
        tracks.find((t) => t.languageCode?.startsWith('en')) ||
        tracks.find((t) => !t.languageCode?.startsWith('zh')) ||
        tracks[0];

      if (chosen?.baseUrl) {
        window.postMessage(
          {
            source: MSG_SOURCE,
            type: 'TRACK_DISCOVERED',
            videoId: r?.videoDetails?.videoId || '',
            baseUrl: chosen.baseUrl,
            lang: chosen.languageCode || 'en',
          },
          '*',
        );
      }
    } catch {
      // Ignore malformed player response
    }
  }

  // Intercept fetch for /api/timedtext
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (...args: Parameters<typeof fetch>) {
    const res = await origFetch(...args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] as Request)?.url || '';
      if (url.includes('/api/timedtext')) {
        const clone = res.clone();
        clone
          .text()
          .then((body) => {
            if (body) {
              window.postMessage(
                {
                  source: MSG_SOURCE,
                  type: 'TIMEDTEXT_CAPTURED',
                  url,
                  body,
                },
                '*',
              );
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore
    }
    return res;
  };

  function checkInitialResponse() {
    const win = window as unknown as {
      ytInitialPlayerResponse?: unknown;
    };
    if (win.ytInitialPlayerResponse) {
      postTracksFromPlayerResponse(win.ytInitialPlayerResponse);
    }
    // Also check movie_player API if present
    const player = document.getElementById('movie_player') as
      | (HTMLElement & { getPlayerResponse?: () => unknown })
      | null;
    if (player && typeof player.getPlayerResponse === 'function') {
      postTracksFromPlayerResponse(player.getPlayerResponse());
    }
  }

  window.addEventListener('yt-navigate-finish', () => {
    setTimeout(checkInitialResponse, 500);
  });

  window.addEventListener('message', (e) => {
    if (e.data?.source === 'tans-content' && e.data?.type === 'REQUEST_YT_TRACKS') {
      checkInitialResponse();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(checkInitialResponse, 600));
  } else {
    setTimeout(checkInitialResponse, 600);
  }
})();
