// HlsPlayer — plays the backup provider's HLS links in the browser.
//
// The primary provider returns a *web page* per match, which the viewer shows
// in an <iframe>. The backup provider returns raw `.m3u8` playlists instead, so
// an iframe cannot render them: iOS/Safari play HLS natively, everything else
// needs hls.js (MSE). hls.js is loaded on demand — it is ~75 kB gzipped and
// must not sit in the main bundle.
//
// Resilience: providers rotate and expire links, so the player falls through
// the match's server list on a fatal error instead of stranding the viewer on
// a dead stream. Only when every link has failed does it surface an error.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, Tv } from 'lucide-react';
import type { FallbackServer } from '@/app/services/fallbackStreams';

type PlayerState = 'loading' | 'playing' | 'error' | 'unsupported';

export interface HlsPlayerProps {
  servers: FallbackServer[];
  /** Accessible label, usually "<home> vs <away> live stream". */
  title: string;
  className?: string;
}

/**
 * `video.play()` is not implemented in every environment (jsdom returns
 * `undefined` instead of a promise), and a blocked autoplay rejects. Neither
 * should ever break the render, so the result is only awaited when it exists.
 */
function safePlay(video: HTMLVideoElement): void {
  try {
    const result = video.play?.();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* autoplay blocked — the controls are right there */
  }
}

/** Safari/iOS answer with a MIME type for HLS; Chromium/Firefox return "". */
export function canPlayHlsNatively(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const video = document.createElement('video');
    return Boolean(video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl'));
  } catch {
    return false;
  }
}

export function HlsPlayer({ servers, title, className }: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PlayerState>('loading');
  const [message, setMessage] = useState<string | null>(null);
  /** Bumped by "Retry" so the attach effect runs again for the same URL. */
  const [retryToken, setRetryToken] = useState(0);

  const current = servers[attempt];
  const currentUrl = current?.url;
  const hasMoreServers = attempt < servers.length - 1;

  // A new server list (new match) starts from the top.
  useEffect(() => {
    setAttempt(0);
  }, [servers]);

  const failCurrent = useCallback(() => {
    if (attempt < servers.length - 1) {
      // Another link is waiting; the effect below re-runs for it.
      setAttempt(attempt + 1);
      return;
    }
    setState('error');
    setMessage(
      servers.length > 1
        ? 'Every stream link for this match has stopped responding.'
        : 'This stream link is not responding.',
    );
  }, [attempt, servers.length]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentUrl) return;

    let disposed = false;
    let player: { destroy: () => void } | null = null;

    setState('loading');
    setMessage(null);

    const markPlaying = () => {
      if (!disposed) setState('playing');
    };

    // Native HLS first: it keeps hardware decoding on iOS and avoids shipping
    // hls.js to devices that do not need it.
    if (canPlayHlsNatively()) {
      video.src = currentUrl;
      video.addEventListener('loadedmetadata', markPlaying, { once: true });
      video.addEventListener('error', failCurrent, { once: true });
      safePlay(video);
      return () => {
        disposed = true;
        video.removeEventListener('loadedmetadata', markPlaying);
        video.removeEventListener('error', failCurrent);
        video.removeAttribute('src');
        video.load();
      };
    }

    let cancelled = false;
    void (async () => {
      let Hls: typeof import('hls.js').default | null = null;
      try {
        // The "light" build drops subtitles, alternate audio and EME — none of
        // which live football needs — and is ~45% smaller than the full build,
        // which would otherwise breach the 500 kB per-chunk budget.
        const module = await import('hls.js/light');
        Hls = module.default;
      } catch {
        Hls = null;
      }
      if (disposed || cancelled) return;

      if (!Hls || !Hls.isSupported()) {
        // Neither MSE nor native HLS: nothing here can play this stream.
        setState('unsupported');
        setMessage('This browser cannot play HLS video. Try Safari, or another browser.');
        return;
      }

      const hls = new Hls({
        // Live playlists drift; keep the player near the edge without
        // re-buffering on every discontinuity.
        liveSyncDurationCount: 3,
        maxBufferLength: 20,
        enableWorker: true,
      });
      player = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, markPlaying);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data?.fatal) return;
        hls.destroy();
        player = null;
        if (!disposed) failCurrent();
      });

      hls.loadSource(currentUrl);
      hls.attachMedia(video);
      safePlay(video);
    })();

    return () => {
      cancelled = true;
      disposed = true;
      player?.destroy();
      player = null;
    };
  }, [currentUrl, failCurrent, retryToken]);

  const retry = () => {
    setAttempt(0);
    setState('loading');
    setMessage(null);
    // Same URL, so the effect needs an explicit nudge to re-attach.
    setRetryToken((token) => token + 1);
  };

  if (servers.length === 0) {
    return (
      <div className={wrapperClass(className)}>
        <PlayerMessage
          icon={<Tv className="h-8 w-8 text-slate-400" />}
          title="No stream link"
          body="This match has no playable link right now."
        />
      </div>
    );
  }

  return (
    <div className={wrapperClass(className)} data-testid="hls-player">
      <video
        ref={videoRef}
        key={retryToken}
        className="absolute inset-0 h-full w-full bg-black object-contain"
        controls
        autoPlay
        muted
        playsInline
        preload="metadata"
        aria-label={title}
        data-testid="hls-video"
      />

      {state === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/70 text-white">
          <Loader2 className="h-9 w-9 animate-spin text-accent" />
          <p className="text-sm font-semibold">Connecting to {current?.name ?? 'the stream'}…</p>
        </div>
      )}

      {(state === 'error' || state === 'unsupported') && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-6 text-center text-white">
          <AlertTriangle className="h-9 w-9 text-amber-400" />
          <p className="max-w-sm text-sm">{message ?? 'This stream could not be played.'}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {hasMoreServers && (
              <button
                type="button"
                onClick={() => setAttempt((previous) => previous + 1)}
                className="rounded-md bg-white/10 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/20"
              >
                Try another server
              </button>
            )}
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-sm font-bold text-background hover:bg-accent/90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      )}

      {state === 'playing' && current && (
        <span
          className="pointer-events-none absolute bottom-14 right-3 rounded bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/80"
          data-testid="hls-server-label"
        >
          {current.name}
        </span>
      )}
    </div>
  );
}

function wrapperClass(className?: string): string {
  return ['relative aspect-video w-full overflow-hidden bg-black', className]
    .filter(Boolean)
    .join(' ');
}

function PlayerMessage({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white">
      {icon}
      <p className="text-sm font-bold">{title}</p>
      <p className="max-w-sm text-xs text-slate-300">{body}</p>
    </div>
  );
}
