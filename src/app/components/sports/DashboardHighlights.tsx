import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Film, Loader2, Play, X } from 'lucide-react';
import { fetchLatestHighlights } from '@/app/services/latestHighlights';
import { fetchEspnClipVideos, fetchEspnVideoHighlights, type EspnVideoHighlight } from '@/app/services/espnVideos';
import { isDirectMediaUrl, type HighlightVideo } from '@/app/services/matchHighlights';

/** Homepage: one featured ESPN video and up to four smaller, provider-backed clips. */
const SMALL_CLIPS = 4;
const MAX_CLIPS = SMALL_CLIPS + 1;

function clipAge(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (mins < 60) return `${mins}m`;
  if (mins < 2880) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
}

/** Full player on click, with a published ESPN link if media fails or is geofenced. */
const ClipPlayerModal: React.FC<{
  clip: EspnVideoHighlight;
  onClose: () => void;
}> = ({ clip, onClose }) => {
  const [videos, setVideos] = useState<HighlightVideo[] | null>(null);
  const [mediaFailed, setMediaFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setVideos(null);
    setMediaFailed(false);
    fetchEspnClipVideos(clip).then((list) => {
      if (alive) setVideos(list);
    });
    return () => { alive = false; };
  }, [clip]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const direct = videos?.find((v) => isDirectMediaUrl(v.url)) ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${clip.title} — clip player`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <div
        data-testid="clip-player"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
      >
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-foreground">{clip.title}</h3>
            <p className="truncate text-[11px] text-text-tertiary">
              {clip.leagueLabel}
              {clip.teamLabels.length > 0 && ` · ${clip.teamLabels.slice(0, 2).join(' vs ')}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="shrink-0 rounded-lg p-2 text-text-secondary transition-colors hover:bg-white/10 hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative aspect-video w-full bg-black">
          {videos === null ? (
            <div role="status" className="flex h-full flex-col items-center justify-center gap-3 text-text-secondary">
              <Loader2 className="h-8 w-8 animate-spin text-accent" aria-hidden="true" />
              <p className="text-sm">Loading the video from ESPN…</p>
            </div>
          ) : direct && !mediaFailed ? (
            <video
              key={direct.url}
              className="h-full w-full"
              src={direct.url}
              poster={clip.image || direct.thumbnail || undefined}
              controls
              autoPlay
              playsInline
              onError={() => setMediaFailed(true)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <Film className="h-10 w-10 text-text-tertiary" aria-hidden="true" />
              <p className="max-w-md text-sm text-text-secondary">
                {mediaFailed
                  ? "The video refused to play here — ESPN geofences or expires some clips. You can try the clip on ESPN."
                  : "ESPN hasn't published a playable file for this clip yet."}
              </p>
              <a
                href={clip.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
              >
                Open on ESPN <span aria-hidden="true">↗</span>
              </a>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-[11px] text-text-tertiary">
          <span>Clip hosted by ESPN{clip.publishedAt ? ` · ${clipAge(clip.publishedAt)} ago` : ''}</span>
          <a href={clip.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">
            Clip page ↗
          </a>
        </div>
      </div>
    </div>
  );
};

/** Hover starts a silent preview only after the pointer settles; touch never preloads media. */
function ClipArtwork({ clip, featured, hovered }: {
  clip: EspnVideoHighlight;
  featured: boolean;
  hovered: boolean;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!hovered || !clip.clipApiHref || previewUrl || previewFailed) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      fetchEspnClipVideos(clip)
        .then((videos) => {
          if (!alive) return;
          const direct = videos.find((video) => isDirectMediaUrl(video.url));
          if (direct) setPreviewUrl(direct.url);
          else setPreviewFailed(true);
        })
        .catch(() => { if (alive) setPreviewFailed(true); });
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [clip, hovered, previewUrl, previewFailed]);

  useEffect(() => {
    const video = videoRef.current;
    if (!hovered || !video || !previewUrl || previewFailed) return;
    try {
      // Muted is required by autoplay policy; no audio or controls on hover.
      const playback = video.play();
      playback?.catch((error) => {
        // Leaving a card can interrupt play before it starts; that is not a
        // broken clip, so let the next hover try again.
        if (error?.name !== 'AbortError') setPreviewFailed(true);
      });
    } catch {
      setPreviewFailed(true);
    }
    return () => {
      video.pause();
      try { video.currentTime = 0; } catch { /* Some browsers cannot seek before metadata loads. */ }
    };
  }, [hovered, previewUrl, previewFailed]);

  return (
    <span className={`relative block w-full shrink-0 overflow-hidden bg-gradient-to-br from-accent-deep/35 to-surface ${featured ? 'aspect-video lg:h-96 lg:aspect-auto' : 'aspect-video'}`}>
      {clip.image && (
        <img
          src={clip.image}
          alt=""
          loading="lazy"
          decoding="async"
          width="800"
          height="450"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={(event) => { event.currentTarget.style.display = 'none'; }}
        />
      )}
      {hovered && previewUrl && !previewFailed && (
        <video
          ref={videoRef}
          data-testid={`hover-preview-${clip.id}`}
          src={previewUrl}
          muted
          loop
          playsInline
          autoPlay
          preload="none"
          poster={clip.image || undefined}
          aria-hidden="true"
          onError={() => setPreviewFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background-deep/60 via-transparent to-transparent" aria-hidden="true" />
      {featured && (
        <span className="absolute left-4 top-4 rounded-md bg-background-deep/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-accent backdrop-blur">
          Featured video
        </span>
      )}
      <span className={`absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-accent-deep/95 text-white shadow-xl shadow-black/40 transition-transform group-hover:scale-110 ${featured ? 'h-16 w-16' : 'h-10 w-10 sm:h-12 sm:w-12'}`} aria-hidden="true">
        <Play className={featured ? 'h-7 w-7 fill-current' : 'h-4 w-4 fill-current sm:h-5 sm:w-5'} />
      </span>
    </span>
  );
}

function HighlightCard({ clip, featured = false, onPlay }: {
  clip: EspnVideoHighlight;
  featured?: boolean;
  onPlay: (clip: EspnVideoHighlight) => void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onClick={() => { setHovered(false); onPlay(clip); }}
      aria-label={`Play ${clip.title} video`}
      data-testid={`highlight-card-${clip.id}`}
      className={`group min-w-0 overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-accent/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${featured ? 'grid w-full lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]' : 'flex w-full flex-col'}`}
    >
      <ClipArtwork clip={clip} featured={featured} hovered={hovered} />
      <span className={`flex min-w-0 flex-1 flex-col ${featured ? 'p-5 sm:p-7' : 'p-3 sm:p-4'}`}>
        <span className="text-[10px] font-bold uppercase tracking-wider text-accent">ESPN · {clip.leagueLabel}</span>
        <span className={`mt-2 line-clamp-2 block font-bold leading-snug text-white ${featured ? 'text-xl sm:text-2xl' : 'text-sm sm:text-base'}`}>{clip.title}</span>
        {featured && clip.description && <span className="mt-3 line-clamp-3 text-sm leading-6 text-text-secondary">{clip.description}</span>}
        {clip.teamLabels.length > 0 && <span className="mt-2 block truncate text-xs text-text-secondary">{clip.teamLabels.slice(0, 2).join(' vs ')}</span>}
        <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs font-semibold text-accent">
          <span className="inline-flex items-center gap-1.5"><Play className="h-3.5 w-3.5" aria-hidden="true" /> {featured ? 'Play featured clip' : 'Play clip here'}</span>
          {clip.publishedAt && <span className="font-normal text-text-tertiary">{clipAge(clip.publishedAt)} ago</span>}
        </span>
      </span>
    </button>
  );
}

interface LoadedClips {
  clips: EspnVideoHighlight[];
  source: 'espn' | 'cached' | 'direct' | 'unavailable';
}

export function DashboardHighlights() {
  const [result, setResult] = useState<LoadedClips | null>(null);
  const [playing, setPlaying] = useState<EspnVideoHighlight | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    const load = async () => {
      try {
        const feed = await fetchLatestHighlights(controller.signal);
        if (alive) setResult({ clips: feed.highlights.slice(0, MAX_CLIPS), source: feed.source });
      } catch {
        if (controller.signal.aborted) return;
        // The public ESPN client is a real, no-key fallback if the serverless
        // route is unreachable. Never replace missing clips with demo videos.
        try {
          const direct = await fetchEspnVideoHighlights(attempt > 0);
          if (alive) setResult({ clips: direct.slice(0, MAX_CLIPS), source: direct.length ? 'direct' : 'unavailable' });
        } catch {
          if (alive) setResult({ clips: [], source: 'unavailable' });
        }
      }
    };
    void load();
    return () => { alive = false; controller.abort(); };
  }, [attempt]);

  return (
    <section id="highlights" aria-labelledby="dashboard-highlights-heading" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-10 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">On screen</p>
          <h2 id="dashboard-highlights-heading" className="font-display mt-1 text-2xl font-semibold uppercase tracking-wide text-foreground">
            Watch the action
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Published ESPN highlights. Hover to preview silently when available, or play a clip here.
          </p>
          {result?.source === 'cached' && <p className="mt-1 text-xs text-yellow-300">Recently cached ESPN clips — live feed temporarily unavailable.</p>}
        </div>
        <div className="flex items-center gap-4 text-xs font-bold">
          <Link to="/streams" className="text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">Live streams →</Link>
          <Link to="/highlights" className="text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">All highlights →</Link>
        </div>
      </div>

      {result === null ? (
        <div role="status" aria-label="Loading highlights" className="space-y-4">
          <div data-testid="highlight-skeleton" className="h-64 animate-pulse rounded-xl border border-border bg-surface sm:h-80" />
          <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {Array.from({ length: SMALL_CLIPS }).map((_, i) => (
              <div key={i} data-testid="highlight-skeleton" className="aspect-video animate-pulse rounded-xl border border-border bg-surface" />
            ))}
          </div>
        </div>
      ) : result.clips.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-5 py-6 text-sm text-text-secondary">
          <p>{result.source === 'unavailable'
            ? 'Highlights are unavailable right now. Please try again shortly.'
            : 'No clips right now — the connected ESPN feed has no recent highlights to show.'}</p>
          <button type="button" className="mt-3 text-sm font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" onClick={() => { setResult(null); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      ) : (
        <div className="space-y-4">
          <HighlightCard key={result.clips[0].id} clip={result.clips[0]} featured onPlay={setPlaying} />
          {result.clips.length > 1 && (
            <div aria-label="More highlight clips" className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
              {result.clips.slice(1).map((clip) => (
                <HighlightCard key={clip.id} clip={clip} onPlay={setPlaying} />
              ))}
            </div>
          )}
        </div>
      )}

      {playing && <ClipPlayerModal clip={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}

export default DashboardHighlights;
