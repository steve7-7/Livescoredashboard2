import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Clock, Film, Loader2, Play, X } from 'lucide-react';
import {
  fetchEspnClipVideos,
  fetchEspnVideoHighlights,
  type EspnVideoHighlight,
} from '@/app/services/espnVideos';
import { isDirectMediaUrl, type HighlightVideo } from '@/app/services/matchHighlights';

/**
 * "Match highlights" strip for the dashboard — ESPN's own video clips,
 * pulled through the same client the /highlights page uses (which shares a
 * five-minute cache, so visiting one refreshes the other). Six clips max,
 * same card footprint as a scorecard: thumbnail strip, league + teams,
 * headline.
 *
 * Clicking a card plays the clip HERE. The clip's content.core.api record
 * exposes a direct .mp4 (verified against the live feed); the player resolves
 * it lazily on open and drops it into a <video> tag, so browsing the strip
 * costs nothing extra. Streams that turn out unplayable (geo-walls, expired
 * encodes, a host refusing the load) say so plainly and offer the ESPN clip
 * page instead — never a silent dead player.
 *
 * Thumbnails are the provider's own; when one is missing or dead the strip
 * shows the brand gradient band instead — no stock stand-ins.
 */

const MAX_CLIPS = 6;

function clipAge(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (mins < 60) return `${mins}m`;
  if (mins < 2880) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
}

/**
 * In-app clip player. Resolves the playable source on open; shows a <video>
 * only when one exists, and an honest fallback panel (with the ESPN clip page
 * as the escape hatch) otherwise. Escape or an outside click closes it.
 */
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
    // The resolver never rejects — [] means "no playable source was found".
    fetchEspnClipVideos(clip).then((list) => {
      if (alive) setVideos(list);
    });
    return () => {
      alive = false;
    };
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
              <Loader2 className="h-8 w-8 animate-spin text-accent" />
              <p className="text-sm">Loading the stream from ESPN…</p>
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
              <Film className="h-10 w-10 text-text-tertiary" />
              <p className="max-w-md text-sm text-text-secondary">
                {mediaFailed
                  ? "The stream refused to play here — ESPN geofences or expires some clips. The clip itself is fine on their site."
                  : "ESPN hasn't published a playable file for this clip yet."}
              </p>
              <a
                href={clip.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
              >
                Open on ESPN <span aria-hidden>↗</span>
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

const HighlightCard: React.FC<{
  clip: EspnVideoHighlight;
  onPlay: (clip: EspnVideoHighlight) => void;
}> = ({ clip, onPlay }) => (
  <button
    type="button"
    onClick={() => onPlay(clip)}
    data-testid={`highlight-card-${clip.id}`}
    className="group flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition-colors hover:border-accent/40 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:w-auto sm:shrink"
  >
    <span className="relative block h-40 overflow-hidden bg-gradient-to-br from-accent/20 to-accent-deep/20">
      {clip.image && (
        <img
          src={clip.image}
          alt=""
          loading="lazy"
          decoding="async"
          width="800"
          height="480"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" aria-hidden />
      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/90 backdrop-blur">
        <Play className="h-3 w-3" aria-hidden /> ESPN
      </span>
      {clip.publishedAt && (
        <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur">
          <Clock className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden />
          {clipAge(clip.publishedAt)} ago
        </span>
      )}
      <span className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-background opacity-90 shadow transition-transform group-hover:scale-110">
        <Play className="h-4 w-4 fill-current" aria-hidden />
      </span>
    </span>
    <span className="block p-4">
      <span className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
        <span className="shrink-0 text-red-400">{clip.leagueLabel}</span>
        {clip.teamLabels.length > 0 && (
          <>
            <span aria-hidden>•</span>
            <span className="min-w-0 truncate">{clip.teamLabels.slice(0, 2).join(' vs ')}</span>
          </>
        )}
      </span>
      <span className="block text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-accent">
        {clip.title}
      </span>
      <span className="mt-3 flex items-center gap-1 border-t border-border pt-2.5 text-[11px] font-semibold text-accent">
        <Play className="h-3 w-3" aria-hidden /> Play clip here
      </span>
    </span>
  </button>
);

export function DashboardHighlights() {
  const [clips, setClips] = useState<EspnVideoHighlight[] | null>(null);
  const [playing, setPlaying] = useState<EspnVideoHighlight | null>(null);

  useEffect(() => {
    let alive = true;
    fetchEspnVideoHighlights()
      .then((list) => {
        if (alive) setClips(list.slice(0, MAX_CLIPS));
      })
      .catch(() => {
        // The client already swallows per-league failures; a rejection means
        // nothing answered at all. Keep the section honest, not empty-looking.
        if (alive) setClips([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section id="highlights" aria-labelledby="dashboard-highlights-heading" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="section-title text-xs text-accent">From the ESPN desks</p>
          <h2 id="dashboard-highlights-heading" className="mt-1 text-xl font-semibold text-foreground">
            Match highlights
          </h2>
          <p className="mt-1 text-xs text-text-tertiary">
            Latest published clips across the covered leagues — tap a card to play it right here.
          </p>
        </div>
        <Link
          to="/highlights"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          All highlights <span aria-hidden>→</span>
        </Link>
      </div>

      {clips === null ? (
        <div className="flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              data-testid="highlight-skeleton"
              className="w-72 shrink-0 animate-pulse rounded-xl border border-border bg-surface sm:w-auto"
            >
              <div className="h-40 rounded-t-xl bg-white/5" />
              <div className="space-y-2 p-4">
                <div className="h-3 w-1/3 rounded bg-white/10" />
                <div className="h-4 w-5/6 rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      ) : clips.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-5 py-6 text-sm text-text-secondary">
          No clips right now — highlights usually land a few minutes after the final whistle.
          Nothing is invented here, so an empty desk shows as empty.
        </div>
      ) : (
        <div className="flex snap-x gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {clips.map((clip) => (
            <HighlightCard key={clip.id} clip={clip} onPlay={setPlaying} />
          ))}
        </div>
      )}

      {playing && <ClipPlayerModal clip={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}

export default DashboardHighlights;
