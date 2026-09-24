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
 * Featured clips for the dashboard — two real ESPN videos in the screenshot's
 * two-column watch layout, with a link to the full /highlights page. Both
 * surfaces share the same five-minute feed cache and provider thumbnails.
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

const MAX_CLIPS = 2;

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
    className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
  >
    <span className="relative block h-52 w-full overflow-hidden bg-gradient-to-br from-accent-deep/35 to-surface sm:h-64">
      {clip.image && (
        <img
          src={clip.image}
          alt=""
          loading="lazy"
          decoding="async"
          width="800"
          height="480"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={(event) => { event.currentTarget.style.display = 'none'; }}
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-background-deep via-background-deep/20 to-transparent" aria-hidden="true" />
      <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-md bg-background-deep/80 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur">
        <Play className="h-3 w-3 fill-current text-accent" aria-hidden="true" /> ESPN clip
      </span>
      <span className="absolute bottom-4 left-4 right-16">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-accent">{clip.leagueLabel}</span>
        <span className="mt-1 line-clamp-2 block text-lg font-bold leading-snug text-white sm:text-xl">{clip.title}</span>
        {clip.teamLabels.length > 0 && <span className="mt-1 block truncate text-xs text-white/75">{clip.teamLabels.slice(0, 2).join(' vs ')}</span>}
      </span>
      <span className="absolute bottom-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-accent-deep text-white shadow-lg shadow-black/40 transition-transform group-hover:scale-110">
        <Play className="h-5 w-5 fill-current" aria-hidden="true" />
      </span>
    </span>
    <span className="flex w-full items-center justify-between gap-3 px-4 py-3 text-xs font-semibold text-accent">
      <span className="inline-flex items-center gap-1.5"><Play className="h-3.5 w-3.5" aria-hidden="true" /> Play clip here</span>
      {clip.publishedAt && <span className="shrink-0 font-normal text-text-tertiary">{clipAge(clip.publishedAt)} ago</span>}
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
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">On screen</p>
          <h2 id="dashboard-highlights-heading" className="font-display mt-1 text-2xl font-semibold uppercase tracking-wide text-foreground">
            Watch the action
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Watch published ESPN highlights here, or explore available live streams.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-bold">
          <Link to="/streams" className="text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">Live streams →</Link>
          <Link to="/highlights" className="text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">All highlights →</Link>
        </div>
      </div>

      {clips === null ? (
        <div className="grid gap-4 sm:grid-cols-2" aria-label="Loading highlights" role="status">
          {Array.from({ length: MAX_CLIPS }).map((_, i) => (
            <div key={i} data-testid="highlight-skeleton" className="animate-pulse overflow-hidden rounded-xl border border-border bg-surface">
              <div className="h-52 bg-white/5 sm:h-64" />
              <div className="h-11 bg-surface" />
            </div>
          ))}
        </div>
      ) : clips.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-5 py-6 text-sm text-text-secondary">
          No clips right now — highlights usually land a few minutes after the final whistle.
          Nothing is invented here, so an empty desk shows as empty.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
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
