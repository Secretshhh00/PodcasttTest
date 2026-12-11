/**
 * YouTube IFrame Player API controller for background podcast music.
 * Supports smooth real-time volume adjustments, looping, and browser autoplay-unlock.
 */

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (vol: number) => void;
  unMute: () => void;
  isMuted: () => boolean;
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    elementId: string,
    options: {
      height: string | number;
      width: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: () => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function extractYouTubeVideoId(rawUrl?: string): string {
  const fallback = 'G5tnusLb7bc';
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const seg = url.pathname.replace(/^\/+/, '').split('/')[0];
      if (seg) return seg;
    }
    const vParam = url.searchParams.get('v');
    if (vParam) return vParam;
    const parts = url.pathname.split('/').filter(Boolean);
    const embedIdx = parts.findIndex(
      (p) => p === 'embed' || p === 'shorts' || p === 'live',
    );
    if (embedIdx >= 0 && parts[embedIdx + 1]) {
      return parts[embedIdx + 1];
    }
  } catch {
    const match = trimmed.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/);
    if (match?.[1]) return match[1];
  }
  return fallback;
}

let apiLoadPromise: Promise<YTNamespace | null> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => resolve(window.YT ?? null), 8000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevCallback) {
        try {
          prevCallback();
        } catch {
          // Ignore
        }
      }
      resolve(window.YT ?? null);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        resolve(null);
      };
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

class YouTubeAudioEngine {
  private player: YTPlayerInstance | null = null;
  private ready = false;
  private initStarted = false;
  private desiredEnabled = false;
  private desiredVideoId = 'G5tnusLb7bc';
  private loadedVideoId = 'G5tnusLb7bc';
  private desiredVolume = 0.45;
  private blocked = false;
  private listeners = new Set<(blocked: boolean) => void>();

  public subscribeBlocked(cb: (blocked: boolean) => void): () => void {
    this.listeners.add(cb);
    cb(this.blocked);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private setBlocked(val: boolean) {
    if (this.blocked === val) return;
    this.blocked = val;
    this.listeners.forEach((cb) => cb(val));
  }

  private ensureMountNode(): string {
    const hostId = 'ph-yt-audio-host';
    let host = document.getElementById(hostId);
    if (!host) {
      host = document.createElement('div');
      host.id = hostId;
      host.setAttribute('aria-hidden', 'true');
      host.style.position = 'fixed';
      host.style.right = '0';
      host.style.bottom = '0';
      host.style.width = '2px';
      host.style.height = '2px';
      host.style.opacity = '0.001';
      host.style.pointerEvents = 'none';
      host.style.overflow = 'hidden';
      host.style.zIndex = '-1';
      document.body.appendChild(host);
    }
    const targetId = 'ph-yt-player-slot';
    if (!document.getElementById(targetId)) {
      const inner = document.createElement('div');
      inner.id = targetId;
      host.appendChild(inner);
    }
    return targetId;
  }

  private async ensurePlayer() {
    if (this.player || this.initStarted) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.initStarted = true;

    const YT = await loadYouTubeIframeApi();
    if (!YT || typeof YT.Player !== 'function') {
      this.initStarted = false;
      return;
    }

    const slotId = this.ensureMountNode();
    const initialId = this.desiredVideoId;
    this.loadedVideoId = initialId;

    this.player = new YT.Player(slotId, {
      height: '2',
      width: '2',
      videoId: initialId,
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        loop: 1,
        playlist: initialId,
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: () => {
          this.ready = true;
          this.applyDesiredState();
        },
        onStateChange: (event) => {
          // 1 = PLAYING, 0 = ENDED
          if (event.data === 1) {
            if (!this.desiredEnabled) {
              try {
                this.player?.pauseVideo();
              } catch {
                // Ignore
              }
              return;
            }
            this.setBlocked(false);
          } else if (event.data === 0 && this.desiredEnabled && this.player) {
            try {
              this.player.playVideo();
            } catch {
              // Ignore
            }
          }
        },
        onError: () => {
          this.setBlocked(false);
        },
      },
    });
  }

  private applyDesiredState() {
    if (!this.player || !this.ready) return;
    const pct = Math.max(0, Math.min(100, Math.round(this.desiredVolume * 100)));
    try {
      if (this.desiredVideoId !== this.loadedVideoId) {
        this.loadedVideoId = this.desiredVideoId;
        this.player.loadVideoById({ videoId: this.desiredVideoId });
      }
      this.player.setVolume(pct);
      if (this.desiredEnabled) {
        this.player.unMute();
        this.player.setVolume(pct);
        this.player.playVideo();
        window.setTimeout(() => {
          if (!this.desiredEnabled || !this.player || !this.ready) return;
          try {
            const st = this.player.getPlayerState();
            // -1 = unstarted, 2 = paused, 5 = cued (3 = buffering is fine)
            if (st === -1 || st === 2 || st === 5 || this.player.isMuted()) {
              this.setBlocked(true);
            }
          } catch {
            // Ignore
          }
        }, 1200);
      } else {
        this.player.pauseVideo();
        this.setBlocked(false);
      }
    } catch {
      // Ignore transient player API failures
    }
  }

  public update(enabled: boolean, rawYoutubeUrl: string | undefined, volume: number) {
    this.desiredEnabled = enabled;
    this.desiredVideoId = extractYouTubeVideoId(rawYoutubeUrl);
    this.desiredVolume = Math.max(0, Math.min(1, volume));

    if (!enabled) {
      this.setBlocked(false);
      if (this.player && this.ready) {
        try {
          this.player.pauseVideo();
        } catch {
          // Ignore
        }
      }
      return;
    }

    if (!this.player) {
      void this.ensurePlayer();
    } else {
      this.applyDesiredState();
    }
  }

  public unlock() {
    if (!this.desiredEnabled) return;
    if (!this.player) {
      void this.ensurePlayer();
      return;
    }
    if (!this.ready) return;
    try {
      const pct = Math.max(0, Math.min(100, Math.round(this.desiredVolume * 100)));
      this.player.unMute();
      this.player.setVolume(pct);
      this.player.playVideo();
      this.setBlocked(false);
    } catch {
      // Ignore
    }
  }

  public stop(resetToStart = false) {
    this.desiredEnabled = false;
    this.setBlocked(false);
    if (this.player && this.ready) {
      try {
        this.player.pauseVideo();
        if (resetToStart) {
          this.player.seekTo?.(0, true);
        }
      } catch {
        // Ignore
      }
    }
  }
}

export const youtubeAudioEngine = new YouTubeAudioEngine();
